// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./provision.mjs', import.meta.url));
const quota = 'a'.repeat(32);
const plus = 'b'.repeat(32);
const discount = 'c'.repeat(32);
const sample = { discount, plus, quota };

function run(files: Partial<typeof sample>, mode = '--check') {
  const dir = mkdtempSync(path.join(tmpdir(), 'santa-stock-'));
  onTestFinished(() => {
    if (
      path.dirname(dir) === path.resolve(tmpdir()) &&
      path.basename(dir).startsWith('santa-stock-')
    )
      rmSync(dir, { recursive: true });
  });
  for (const [kind, content] of Object.entries(files)) {
    writeFileSync(path.join(dir, kind + '.txt'), content);
  }
  const result = spawnSync(process.execPath, [script, mode, dir], {
    encoding: 'utf8',
    env: { ...process.env, SANTA_DATABASE_URL: '', DATABASE_URL: '' },
  });
  const output = result.stdout + result.stderr;
  for (const raw of [quota, plus, discount]) expect(output).not.toContain(raw);
  return { output, status: result.status };
}

describe('New API inventory files', () => {
  it('counts the three UTF-8 exports without database configuration', () => {
    const result = run({ ...sample, quota: '\uFEFF' + quota + '\r\n\r\n' + 'd'.repeat(32) + '\n' });
    expect(result.status).toBe(0);
    expect(result.output).toContain('quota=2 plus=1 discount=1');
  });

  it.each([
    ['test code', 'TEST-123'],
    ['export with name', 'gift\t' + plus],
    ['export with value', plus + '\t7 days'],
    ['invalid length', plus.slice(1)],
    ['non-hex character', 'g' + plus.slice(1)],
    ['duplicate in a file', plus + '\n' + plus],
    ['duplicate between files', quota],
  ])('rejects %s with a line number and no code', (_, line) => {
    const result = run({ ...sample, plus: '\r\n' + line });
    expect(result.status).toBe(1);
    expect(result.output).toContain('plus.txt:');
    expect(result.output).not.toContain(line);
  });

  it('does not silently import a partial batch', () => {
    expect(run({ ...sample, discount: '\r\n' }).output).toContain('discount.txt');
    expect(run({ quota, plus }).output).toContain('discount.txt');
  });

  it('requires a separate connection configuration for a real import', () => {
    const result = run(sample, '--apply');
    expect(result.status).toBe(1);
    expect(result.output).toContain('SANTA_DATABASE_URL');
  });
});
