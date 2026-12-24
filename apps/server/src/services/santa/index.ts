import { TRPCError } from '@trpc/server';
import { Pool } from 'pg';

import {
  maxAttempts,
  minExchanges,
  plan,
  type Send,
  streamReply,
  type Turn,
  writeGiftLine,
} from './agent';
import { santaMode } from './config';
import { dominantStyle, fallbackConcession, fallbackGiftLine, type GiftKind } from './showdown';

const registrationCutoff = Date.parse('2026-12-25T00:00:00+08:00');

let pool: Pool | undefined;
const database = () => {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.SANTA_DATABASE_URL,
      connectionTimeoutMillis: 2500,
      max: 4,
      statement_timeout: 4000,
      idleTimeoutMillis: 10000,
    });
    pool.on('error', () => console.warn('Santa connection unavailable'));
  }
  return pool;
};

export type Query = (
  sql: string,
  args: (string | boolean)[],
) => Promise<{ rows: Record<string, unknown>[] }>;
interface Row {
  attempts: number;
  code: string;
  complete: boolean;
  kind: GiftKind;
  opened: boolean;
  reset_version?: string;
  spent: number;
  turns: Turn[];
}

function reject(reason: string): never {
  throw new TRPCError({ code: 'BAD_REQUEST', message: reason });
}

// Honour previously opened gifts and visits finished under the letter edition.
function completed(row: Row) {
  return row.complete && (row.opened || row.turns.length >= minExchanges);
}

// The personal gift line belongs to the unwrapped gift; never send it before.
const visible = (turns: Turn[], opened: boolean): Turn[] =>
  opened ? turns : turns.map(({ giftLine: _line, ...turn }) => turn);

function isLocalPreview() {
  if (process.env.NODE_ENV !== 'development' || santaMode() !== 'live') return false;
  const url = URL.parse(process.env.SANTA_DATABASE_URL ?? '');
  return !!url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

const previewRow = "current_schema()='santa_preview' AND code LIKE 'TEST-%' AND attempts>0";

export class SantaService {
  constructor(
    private readonly user: string,
    private readonly registeredAt: () => Promise<Date | undefined>,
    private readonly query: Query = (sql, args) => database().query(sql, args),
  ) {}

  private async row(sql: string, ...args: (string | boolean)[]) {
    const result = await this.query(sql, [this.user, ...args]);
    return result.rows[0] as unknown as Row | undefined;
  }

  private async canJoin() {
    const createdAt = await this.registeredAt();
    if (!createdAt || !Number.isFinite(createdAt.getTime())) reject('UNAVAILABLE');
    return createdAt.getTime() < registrationCutoff;
  }

  async read() {
    const row = await this.row(
      isLocalPreview()
        ? `SELECT *, CASE WHEN ${previewRow} THEN xmin::text END AS reset_version FROM santa_2026 WHERE owner_id=$1`
        : 'SELECT * FROM santa_2026 WHERE owner_id=$1',
    );
    const turns = row?.turns ?? [];
    const complete = row ? completed(row) : false;
    const last = turns.at(-1);
    const opened = !!row?.complete && !!row.opened;
    const archived = santaMode() !== 'live';
    return {
      archived,
      registrationRestricted: !archived && !row && !(await this.canJoin()),
      complete,
      gift: opened
        ? { code: row!.code, kind: row!.kind, line: last?.giftLine || fallbackGiftLine(row!.kind) }
        : null,
      result: complete
        ? {
            concession: last?.concession || fallbackConcession,
            style: dominantStyle(turns.map((turn) => turn.style)),
            turn: turns.length,
          }
        : null,
      resetVersion: row?.reset_version ?? undefined,
      turns: visible(turns, opened),
    };
  }

  async reset(version: string) {
    if (!isLocalPreview()) reject('CLOSED');
    // A stale confirmation from another tab must not erase a newer visit.
    const reset = await this.row(
      `UPDATE santa_2026 SET turns='[]'::jsonb, item=NULL, complete=false, opened=false,
        attempts=0, spent=0, lease_until=NULL
       WHERE owner_id=$1 AND ${previewRow} AND xmin::text=$2
         AND (lease_until IS NULL OR lease_until<=now()) RETURNING ticket`,
      version,
    );
    if (!reset) {
      const active = await this.row(
        'SELECT ticket FROM santa_2026 WHERE owner_id=$1 AND lease_until>now()',
      );
      reject(active ? 'BUSY' : 'STALE');
    }
    return this.read();
  }

  async open() {
    // Only the request that actually flips the flag writes the gift line.
    const opened = await this.row(
      `UPDATE santa_2026 SET opened=true
       WHERE owner_id=$1 AND complete AND NOT opened AND jsonb_array_length(turns)>=$2::int
       RETURNING kind, turns`,
      String(minExchanges),
    );
    if (opened) {
      const turns = opened.turns ?? [];
      const line = await writeGiftLine({
        concession: turns.at(-1)?.concession,
        kind: opened.kind,
        style: dominantStyle(turns.map((turn) => turn.style)),
      });
      await this.row(
        `UPDATE santa_2026 SET turns=jsonb_set(turns, ARRAY[(jsonb_array_length(turns)-1)::text, 'giftLine'], to_jsonb($2::text))
         WHERE owner_id=$1 AND opened AND jsonb_array_length(turns)>0`,
        line,
      );
    }
    return this.read();
  }

  async send(input: Send) {
    const iterator = this.stream(input);
    let part = await iterator.next();
    while (!part.done) part = await iterator.next();
    return part.value;
  }

  async *stream(input: Send) {
    if (santaMode() !== 'live') reject('CLOSED');
    let row = await this.row('SELECT * FROM santa_2026 WHERE owner_id=$1');
    if (!row) {
      if (input.turn !== 0) reject('STALE');
      if (!(await this.canJoin())) reject('REGISTRATION_CUTOFF');
      // The unique owner constraint also covers simultaneous first opens on different devices.
      row = await this.row(`UPDATE santa_2026 SET owner_id=$1 WHERE ticket=(
        SELECT ticket FROM santa_2026 WHERE owner_id IS NULL ORDER BY ticket LIMIT 1 FOR UPDATE SKIP LOCKED
      ) RETURNING *`);
      if (!row) reject('EMPTY');
    }
    if (completed(row) || row.turns.length !== input.turn) return this.read();
    if (row.attempts >= maxAttempts) reject('LIMIT');
    const run = plan(row.turns, input, row.spent);
    if (!run) reject('LONG');
    // Commit the attempt before contacting the upstream. No DB connection stays checked out.
    const lease = await this.row(
      `UPDATE santa_2026 SET attempts=attempts+1,spent=spent+$3::int,
        lease_until=now()+interval '50 seconds'
      WHERE owner_id=$1 AND attempts=$2::int AND NOT opened AND NOT complete
      AND jsonb_array_length(turns)=$4::int
      AND (lease_until IS NULL OR lease_until<now()) RETURNING attempts`,
      String(row.attempts),
      String(run.budget),
      String(input.turn),
    );
    if (!lease) reject('BUSY');
    const attempt = String(lease.attempts);
    let saved = false;
    try {
      const answer = yield* streamReply(input, run);
      const turn: Turn = {
        concession: answer.concession,
        grip: answer.grip,
        guest: input.message,
        leak: answer.leak,
        mood: answer.mood,
        santa: answer.text,
        style: answer.style,
        variant: answer.variant,
      };
      const result = await this.row(
        `UPDATE santa_2026 SET turns=$3::text::jsonb,complete=$4::boolean,lease_until=NULL
        WHERE owner_id=$1 AND attempts=$2::int AND NOT opened AND NOT complete RETURNING ticket`,
        attempt,
        JSON.stringify([...row.turns, turn]),
        answer.finished,
      );
      if (!result) reject('STALE');
      saved = true;
    } catch {
      reject('UNAVAILABLE');
    } finally {
      if (!saved)
        await this.row(
          'UPDATE santa_2026 SET lease_until=NULL WHERE owner_id=$1 AND attempts=$2::int',
          attempt,
        );
    }
    return this.read();
  }
}
