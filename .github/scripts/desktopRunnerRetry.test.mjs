import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { parse } from 'yaml';

import { planBuilds } from './desktopRunnerRetry.mjs';

const win = { name: 'windows-2025', os: 'windows-2025' };
const intel = { name: 'macos-intel', os: 'macos-15-intel' };
const unavailable = {
  message: 'The job was not acquired by Runner of type hosted even after multiple attempts',
};
const job = (entry, round, conclusion = 'cancelled') => ({
  name: 'Desktop ' + round + ' - ' + entry.name,
  conclusion,
  status: 'completed',
  runner_name: conclusion === 'success' ? 'hosted' : '',
  steps: [],
  id: round + 1,
});
const fixture = (jobs, overrides = {}) => ({
  jobs,
  selected: [win, intel],
  annotations: async () => [unavailable],
  ...overrides,
});

test('reschedule only unassigned hosts, preserving all finished builds across rounds', async () => {
  const jobs = [job(win, 0, 'success')];
  for (let round = 0; round <= 3; round++) {
    jobs.push(job(intel, round));
    const plan = await planBuilds(fixture(jobs, { round }));
    assert.deepEqual(plan.retry, round === 3 ? [] : [intel]);
    assert.deepEqual(plan.ready, [win.name]);
    assert.deepEqual(plan.skipped, round === 3 ? [intel.name] : []);
  }
  jobs.pop();
  jobs.push(job(intel, 3, 'success'));
  const result = await planBuilds(fixture(jobs, { round: 3 }));
  assert.deepEqual(result.ready, [win.name, intel.name]);
  assert.deepEqual(result.skipped, []);
});

test('ordinary failures, user cancellations, missing jobs and incomplete evidence block publication', async () => {
  const base = job(intel, 0);
  for (const [record, notes] of [
    [{ ...base, conclusion: 'failure', runner_name: 'host' }, [unavailable]],
    [{ ...base, steps: [{ name: 'Setup build environment' }] }, [unavailable]],
    [base, [{ message: 'The operation was canceled.' }]],
    [base, []],
    [{ ...base, status: 'queued' }, [unavailable]],
    [null, []],
  ]) {
    await assert.rejects(
      planBuilds(
        fixture(record ? [record] : [], {
          selected: [intel],
          round: 0,
          annotations: async () => notes,
        }),
      ),
    );
  }
});

test('no artifacts can be published when all runners remain unavailable', async () => {
  await assert.rejects(
    planBuilds(
      fixture(
        [0, 1, 2, 3].map((i) => job(intel, i)),
        { round: 3, selected: [intel] },
      ),
    ),
    /No successful/,
  );
});

test('workflow uses the same signed build steps and gates downstream publication on the final decision', async () => {
  const { jobs } = parse(
    await readFile(new URL('../workflows/release-desktop-stable.yml', import.meta.url), 'utf8'),
  );
  for (let round = 1; round <= 3; round++) {
    const retry = jobs['retry-' + round];
    assert.deepEqual(retry.steps, jobs.build.steps);
    assert.ok(retry.needs.includes('inspect-' + (round - 1)));
    assert.equal(retry.strategy['fail-fast'], false);
    assert.ok(jobs['inspect-' + round].needs.includes('retry-' + round));
  }
  assert.match(jobs['merge-mac-files'].if, /inspect-3.result == 'success'/);
  assert.match(jobs['publish-s3'].if, /merge-mac-files.result == 'success'/);
  assert.match(jobs['record-delivery'].if, /partial == 'false'/);
});

test('a Windows-only delivery survives simultaneous macOS scheduling failures', async () => {
  const arm = { name: 'macos-arm64', os: 'macos-15' };
  const jobs = [job(win, 0, 'success')];
  for (let round = 0; round <= 3; round++) {
    jobs.push(job(arm, round), job(intel, round));
    const plan = await planBuilds(fixture(jobs, { selected: [win, arm, intel], round }));
    assert.deepEqual(plan.ready, [win.name]);
    assert.deepEqual(plan.retry, round === 3 ? [] : [arm, intel]);
    assert.deepEqual(plan.skipped, round === 3 ? [arm.name, intel.name] : []);
  }
});

test('two missing runners recover independently on different retries', async () => {
  const jobs = [job(win, 0), job(intel, 0), job(win, 1, 'success'), job(intel, 1)];
  assert.deepEqual((await planBuilds(fixture(jobs, { round: 1 }))).retry, [intel]);
  jobs.push(job(intel, 2, 'success'));
  assert.deepEqual(await planBuilds(fixture(jobs, { round: 3 })), {
    ready: [win.name, intel.name],
    retry: [],
    skipped: [],
  });
});
