import { describe, expect, it } from 'vitest';

import { cacheEconomicsForProvider, StaleToolResultTrimProcessor } from './StaleToolResultTrim';
import {
  createContext,
  createProcessor,
  previousTurnMessage,
  readFileResult,
  recencyPadding,
  toolMessage,
  writeFileResult,
} from './testUtils';

describe('StaleToolResultTrimProcessor', () => {
  describe('cache-warmth gate', () => {
    const T0 = Date.parse('2026-09-20T08:00:00Z');
    const MIN = 60_000;

    // Filler between the write and the trigger keeps the write result outside
    // the recency tail (keepRecentMessages=3 in createProcessor), so the stale
    // read is a trim candidate; the last two entries fix the turn-boundary
    // timestamps the warmth gate reads.
    const turnMessages = (staleChars: number, gapMs: number, liveChars = 0) => [
      readFileResult('/a.ts', 'x'.repeat(staleChars), [0, 200]),
      writeFileResult('/a.ts'),
      ...(liveChars > 0
        ? [{ content: 'z'.repeat(liveChars), id: 'big-live-doc', role: 'assistant' }]
        : []),
      { content: 'filler 1', id: 'f1', role: 'assistant' },
      { content: 'filler 2', id: 'f2', role: 'assistant' },
      { content: 'filler 3', id: 'f3', role: 'assistant' },
      previousTurnMessage(new Date(T0).toISOString()),
      {
        content: 'next task',
        createdAt: new Date(T0 + gapMs).toISOString(),
        id: 'trigger',
        role: 'user',
      },
      ...recencyPadding(3),
    ];

    it('trims when the gap exceeds the cache TTL (cold cache — trim is free)', async () => {
      const result = await createProcessor().process(
        createContext(turnMessages(5000, 10 * MIN)), // 10 min gap > 5 min TTL
      );

      expect(result.messages[0].content).toContain('superseded by a later write');
      expect(result.metadata.staleToolResultTrim).toMatchObject({
        cacheWarm: false,
        gapMs: 10 * MIN,
        trimmedMessages: 1,
      });
    });

    it('skips the trim on a warm follow-up when savings are small relative to the payload', async () => {
      // Large live payload after the stale read + small saving: rewriting the
      // ~500k chars behind it at write price dwarfs 20 steps of 5k-char savings.
      const result = await createProcessor().process(
        createContext(turnMessages(5000, 1 * MIN, 500_000)),
      );

      expect(result.messages[0].content).toBe('x'.repeat(5000));
      expect(result.metadata.staleToolResultTrim).toMatchObject({
        cacheWarm: true,
        gapMs: 60_000,
        savedChars: 0,
        skippedReason: 'warm-cache',
        trimmedMessages: 0,
      });
      // the gate's economic inputs are recorded for observability
      expect(result.metadata.staleToolResultTrim?.potentialSavedChars).toBeGreaterThan(4000);
      expect(result.metadata.staleToolResultTrim?.gainEstimate).toBeGreaterThan(0);
      expect(result.metadata.staleToolResultTrim?.rewriteCostEstimate).toBeGreaterThan(0);
    });

    it('still trims on a warm follow-up when savings clear the warm thresholds', async () => {
      const result = await createProcessor().process(
        createContext(turnMessages(400_000, 1 * MIN)), // ~400k chars saved, >99% of payload
      );

      expect(result.messages[0].content).toContain('superseded by a later write');
      expect(result.metadata.staleToolResultTrim?.trimmedMessages).toBe(1);
    });

    // Regression (Codex P1): UIChatMessage.createdAt is epoch-ms NUMBER on the
    // canonical path; Date.parse(number) yields NaN, which would silently
    // disable the warmth gate (always "cold").
    it('reads numeric epoch-ms timestamps for the warmth check', async () => {
      const messages = [
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        writeFileResult('/a.ts'),
        { content: 'z'.repeat(500_000), id: 'big-live-doc', role: 'assistant' },
        { content: 'filler', id: 'f1', role: 'assistant' },
        { content: 'filler', id: 'f2', role: 'assistant' },
        { content: 'filler', id: 'f3', role: 'assistant' },
        { content: 'previous turn done', createdAt: T0, id: 'prev', role: 'assistant' },
        { content: 'next task', createdAt: T0 + MIN, id: 'trigger', role: 'user' },
        ...recencyPadding(3),
      ];

      const result = await createProcessor().process(createContext(messages));

      expect(result.metadata.staleToolResultTrim).toMatchObject({
        cacheWarm: true,
        gapMs: MIN,
        skippedReason: 'warm-cache',
      });
    });
  });

  describe('closed-history pinning', () => {
    // Regression (Codex P1): the warm break-even must price the rewrite from
    // the payload frozen at the turn boundary. Counting in-flight output
    // grows the cost estimate step by step and flips a passing trim back to a
    // skip mid-operation — restoring the original prefix.
    it('does not flip the warm-gate decision as in-flight output grows', async () => {
      const T0 = Date.parse('2026-09-20T08:00:00Z');
      const buildMessages = (inFlightChars: number) => [
        readFileResult('/a.ts', 'x'.repeat(200_000), [0, 200]), // big stale read → trim candidate
        writeFileResult('/a.ts'),
        { content: 'filler', id: 'f1', role: 'assistant' },
        { content: 'filler', id: 'f2', role: 'assistant' },
        { content: 'filler', id: 'f3', role: 'assistant' },
        previousTurnMessage(new Date(T0).toISOString()),
        {
          content: 'next task',
          createdAt: new Date(T0 + 60_000).toISOString(), // warm: 1 min gap
          id: 'trigger',
          role: 'user',
        },
        // in-flight output appended as the operation progresses
        toolMessage('lobe-local-system', 'runCommand', 'y'.repeat(inFlightChars)),
        ...recencyPadding(3),
      ];

      const processor = createProcessor();
      const atTurnStart = await processor.process(createContext(buildMessages(0)));
      const midOperation = await processor.process(createContext(buildMessages(2_000_000)));

      expect(atTurnStart.metadata.staleToolResultTrim?.trimmedMessages).toBe(1);
      expect(midOperation.metadata.staleToolResultTrim?.trimmedMessages).toBe(1);
      expect(midOperation.messages[0].content).toBe(atTurnStart.messages[0].content);
    });

    // Regression (Codex P1): the size gate must be measured on the closed
    // history only — otherwise in-flight tool output trips it mid-turn and
    // activates trims that were off at the boundary, flipping the prefix.
    it('does not let in-flight tool output trip the minimum-size gate mid-turn', async () => {
      const processor = new StaleToolResultTrimProcessor({
        keepRecentMessages: 3,
        minTotalToolChars: 10_000,
      });
      const messages = [
        readFileResult('/a.ts', 'x'.repeat(3000), [0, 200]), // closed history: 3k < 10k gate
        writeFileResult('/a.ts'),
        { content: 'start', id: 'u1', role: 'user' },
        // in-flight tool output pushes total tool chars past the gate
        toolMessage('lobe-local-system', 'runCommand', 'y'.repeat(50_000)),
        ...recencyPadding(3),
      ];

      const result = await processor.process(createContext(messages));

      expect(result.messages[0].content).toBe('x'.repeat(3000));
      expect(result.metadata.staleToolResultTrim?.trimmedMessages ?? 0).toBe(0);
    });
  });

  // Regression: a cold turn trimmed old results and the cache stored
  // the trimmed bytes; the next warm follow-up failed the break-even for its
  // new candidates and fell back to the untrimmed history, restoring the full
  // text and invalidating the cache from the first restored result.
  describe('sticky trims across turns', () => {
    const T0 = Date.parse('2026-09-20T08:00:00Z');
    const MIN = 60_000;
    const at = (ms: number) => new Date(ms).toISOString();
    const fillers = (prefix: string) =>
      Array.from({ length: 3 }, (_, i) => ({
        content: `${prefix} filler ${i}`,
        id: `${prefix}-f${i}`,
        role: 'assistant',
      }));

    it('keeps an earlier turn’s trims on a warm follow-up that skips new trims', async () => {
      const messages = [
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        writeFileResult('/a.ts'),
        ...fillers('t1'),
        previousTurnMessage(at(T0)),
        // Turn 1 starts after a cold gap, so its trim of /a.ts is free.
        { content: 'turn 1', createdAt: at(T0 + 10 * MIN), id: 'u1', role: 'user' },
        ...fillers('t1-run'),
        readFileResult('/b.ts', 'y'.repeat(5000), [0, 200]),
        writeFileResult('/b.ts'),
        { content: 'z'.repeat(500_000), id: 'big-live-doc', role: 'assistant' },
        ...fillers('t2'),
        { content: 'turn 1 done', createdAt: at(T0 + 20 * MIN), id: 'done1', role: 'assistant' },
        // Turn 2 follows within the TTL; trimming /b.ts would not pay for the rewrite.
        { content: 'turn 2', createdAt: at(T0 + 21 * MIN), id: 'u2', role: 'user' },
        ...recencyPadding(3),
      ];

      const result = await createProcessor().process(createContext(messages));

      expect(result.messages[0].content).toContain('superseded by a later write');
      expect(result.messages.find((m) => m.content === 'y'.repeat(5000))).toBeDefined();
      expect(result.metadata.staleToolResultTrim).toMatchObject({
        cacheWarm: true,
        carriedMessages: 1,
        skippedReason: 'warm-cache',
        trimmedMessages: 1,
      });
    });

    it('keeps the placeholder an earlier turn chose when a later event matches another rule', async () => {
      const messages = [
        readFileResult('/c.ts', 'x'.repeat(5000), [0, 200]),
        readFileResult('/c.ts', 'x'.repeat(5000), [0, 200]),
        ...fillers('t1'),
        previousTurnMessage(at(T0)),
        { content: 'turn 1', createdAt: at(T0 + 10 * MIN), id: 'u1', role: 'user' },
        // Turn 1 writes the file: by turn 2 the first read also counts as superseded by a write.
        writeFileResult('/c.ts'),
        ...fillers('t2'),
        { content: 'turn 1 done', createdAt: at(T0 + 20 * MIN), id: 'done1', role: 'assistant' },
        { content: 'turn 2', createdAt: at(T0 + 30 * MIN), id: 'u2', role: 'user' },
        ...recencyPadding(3),
      ];

      const result = await createProcessor().process(createContext(messages));

      expect(result.messages[0].content).toBe(
        '[readFile result trimmed: /c.ts (lines 0-200) — the same range was read again later. Refer to the newer read, or call readFile again if needed.]',
      );
    });

    // Regression: the warm gate priced the whole payload, including context
    // injected into the trigger only for that request (an active-document
    // snapshot). The next turn's replay no longer saw the injection, so it
    // reached a different verdict than the turn itself had.
    it('reaches the same warm-gate verdict when the turn is replayed without its send-time injection', async () => {
      const history = [
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        writeFileResult('/a.ts'),
        ...fillers('t1'),
        previousTurnMessage(at(T0)),
      ];
      const turn1 = (content: string) => ({
        content,
        createdAt: at(T0 + MIN),
        id: 'u1',
        role: 'user',
      });

      const sentInTurn1 = await createProcessor().process(
        createContext([
          ...history,
          turn1(`turn 1\n\n<active_topic_document>${'d'.repeat(500_000)}</active_topic_document>`),
          ...recencyPadding(3),
        ]),
      );
      const replayedInTurn2 = await createProcessor().process(
        createContext([
          ...history,
          turn1('turn 1'),
          ...fillers('t1-run'),
          { content: 'turn 1 done', createdAt: at(T0 + 2 * MIN), id: 'done1', role: 'assistant' },
          { content: 'turn 2', createdAt: at(T0 + 3 * MIN), id: 'u2', role: 'user' },
          ...recencyPadding(3),
        ]),
      );

      expect(sentInTurn1.messages[0].content).toContain('superseded by a later write');
      expect(replayedInTurn2.messages[0].content).toBe(sentInTurn1.messages[0].content);
    });

    // Regression: the rewrite was priced on string content only, so a large
    // untrimmed tool-call argument behind the candidate (a 500k-char call) did
    // not count, and the gate accepted a rewrite that could never pay back.
    it('prices tool-call arguments behind the candidate in the warm gate', async () => {
      const messages = [
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        {
          content: '',
          id: 'big-custom-call',
          role: 'assistant',
          tools: [
            {
              apiName: 'submitPayload',
              arguments: JSON.stringify({ data: 'w'.repeat(500_000) }),
              id: 'call-w',
              identifier: 'custom-untrimmed-tool',
            },
          ],
        },
        writeFileResult('/a.ts'),
        ...fillers('t1'),
        previousTurnMessage(at(T0)),
        { content: 'turn 1', createdAt: at(T0 + MIN), id: 'u1', role: 'user' },
        ...recencyPadding(3),
      ];

      const result = await createProcessor().process(createContext(messages));

      expect(result.messages[0].content).toBe('x'.repeat(5000));
      expect(result.metadata.staleToolResultTrim?.skippedReason).toBe('warm-cache');
    });

    // Regression: a virtual tail user message (TodoInjector and friends) is
    // re-created at the end of every step; treating it as the turn trigger
    // moved the boundary mid-operation and trimmed the in-flight turn.
    it('ignores virtual tail user messages when locating the turn boundary', async () => {
      const messages = [
        { content: 'turn 1', id: 'u1', role: 'user' },
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        writeFileResult('/a.ts'),
        ...fillers('t1-run'),
        {
          content: '<todos>…</todos>',
          id: 'virtual-last-user-TodoInjector',
          meta: { injectType: 'TodoInjector', virtualLastUser: true },
          role: 'user',
        },
      ];

      const result = await createProcessor().process(createContext(messages));

      expect(result.messages[1].content).toBe('x'.repeat(5000));
    });

    // Production: a steer — a message
    // the user sends into the running operation — is persisted with
    // `metadata.steer` and continues that turn. Counting it as a turn trigger
    // moved the boundary mid-operation: the in-flight write closed, and the
    // warmth gate, measuring the gap from a flattened row that carries its
    // group's start time, read the still-warm cache as cold and trimmed a read
    // every earlier step had already sent.
    it('keeps the trim set frozen when a steer message joins the running turn', async () => {
      // Flattened assistant-group rows all carry the group's start time.
      const inGroup = <T extends object>(message: T) => ({ ...message, createdAt: at(T0) });
      const step = [
        { content: 'turn 1', createdAt: at(T0), id: 'u1', role: 'user' },
        inGroup(readFileResult('/a.ts', 'x'.repeat(5000), [0, 200])),
        inGroup(writeFileResult('/a.ts')),
        ...fillers('t1-run').map(inGroup),
      ];
      const sent = await createProcessor().process(createContext(step));

      const steered = await createProcessor().process(
        createContext([
          ...step,
          {
            content: 'also cover the edge case',
            createdAt: at(T0 + 6 * MIN),
            id: 'steer-1',
            metadata: { steer: true },
            role: 'user',
          },
          ...recencyPadding(3),
        ]),
      );

      expect(sent.messages[1].content).toBe('x'.repeat(5000));
      expect(steered.messages[1].content).toBe(sent.messages[1].content);
    });
  });

  describe('cacheEconomicsForProvider', () => {
    it('returns provider-specific policies and falls back to Anthropic', () => {
      expect(cacheEconomicsForProvider('some-new-provider')).toEqual(
        cacheEconomicsForProvider('anthropic'),
      );
    });

    it('prices the warmth check with the active provider policy', async () => {
      // 10-minute gap: cold under Anthropic's 5-min TTL, still warm under
      // DeepSeek's hour-long disk cache.
      const T0 = Date.parse('2026-09-20T08:00:00Z');
      const messages = [
        readFileResult('/a.ts', 'x'.repeat(5000), [0, 200]),
        writeFileResult('/a.ts'),
        { content: 'z'.repeat(500_000), id: 'big-live-doc', role: 'assistant' },
        { content: 'filler', id: 'f1', role: 'assistant' },
        { content: 'filler', id: 'f2', role: 'assistant' },
        { content: 'filler', id: 'f3', role: 'assistant' },
        previousTurnMessage(new Date(T0).toISOString()),
        {
          content: 'next task',
          createdAt: new Date(T0 + 600_000).toISOString(),
          id: 'trigger',
          role: 'user',
        },
        ...recencyPadding(3),
      ];

      const anthropic = await createProcessor().process(createContext(messages));
      expect(anthropic.metadata.staleToolResultTrim?.cacheWarm).toBe(false);
      expect(anthropic.metadata.staleToolResultTrim?.trimmedMessages).toBe(1);

      const deepseek = await new StaleToolResultTrimProcessor({
        economics: cacheEconomicsForProvider('deepseek'),
        keepRecentMessages: 3,
        minTotalToolChars: 0,
      }).process(createContext(messages));
      expect(deepseek.metadata.staleToolResultTrim).toMatchObject({
        cacheWarm: true,
        skippedReason: 'warm-cache',
      });
    });
  });
});
