import { appendFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// A hosted scheduling failure happens before any step (including a retry action) can run.
const acquisitionError = /job was not acquired by (?:a )?runner of type hosted/i;

export async function planBuilds({ selected, jobs, round, annotations }) {
  if (!Number.isInteger(round) || round < 0 || round > 3) throw new Error('Invalid build round');
  const ready = [],
    retry = [],
    skipped = [];
  for (const entry of selected) {
    for (let attempt = 0; attempt <= round; attempt++) {
      const name = 'Desktop ' + attempt + ' - ' + entry.name;
      const matches = jobs.filter((job) => job.name === name);
      const [job] = matches;
      if (matches.length !== 1 || job.status !== 'completed')
        throw new Error('Missing or ambiguous result for ' + name);
      if (job.conclusion === 'success') {
        ready.push(entry.name);
        break;
      }
      if (
        !['cancelled', 'failure'].includes(job.conclusion) ||
        job.runner_name ||
        !Array.isArray(job.steps) ||
        job.steps.length !== 0 ||
        !(await annotations(job)).some((note) => acquisitionError.test(note.message))
      ) {
        throw new Error(
          'Build did not succeed and has no confirmed hosted runner scheduling failure: ' + name,
        );
      }
      if (attempt === round) {
        if (round < 3) retry.push(entry);
        else skipped.push(entry.name);
      }
    }
  }
  if (!ready.length && !retry.length) throw new Error('No successful desktop build');
  return { ready, retry, skipped };
}

async function inspect(env) {
  const get = async (path) => {
    const response = await fetch(env.GITHUB_API_URL + '/repos/' + env.GITHUB_REPOSITORY + path, {
      headers: { authorization: 'Bearer ' + env.GH_TOKEN, accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error('GitHub returned ' + response.status + ' for ' + path);
    return response.json();
  };
  const round = Number(env.GITHUB_JOB.split('-').at(-1));
  const selected = JSON.parse(env.SELECTED_MATRIX).include;
  const run = '/actions/runs/' + env.GITHUB_RUN_ID;
  // The jobs and check annotations can become visible a few seconds apart.
  let plan;
  for (let read = 0; read < 3; read++) {
    try {
      const { jobs } = await get(run + '/jobs?filter=latest&per_page=100');
      plan = await planBuilds({
        selected,
        round,
        jobs,
        annotations: (job) =>
          get(
            '/check-runs/' + new URL(job.check_run_url).pathname.split('/').at(-1) + '/annotations',
          ),
      });
      break;
    } catch (error) {
      if (read === 2) throw error;
      await delay(5000);
    }
  }
  const { ready, skipped, retry } = plan;
  if (round === 3) {
    const { artifacts } = await get(run + '/artifacts?per_page=100');
    const expected = ready.map((name) => 'release-' + name);
    const actual = artifacts.filter(
      (a) => a.name.startsWith('release-') && !a.expired && a.size_in_bytes > 0,
    );
    if (
      actual.length !== expected.length ||
      !expected.every((name) => actual.some((a) => a.name === name))
    ) {
      throw new Error('Release artifacts do not match successful platforms');
    }
  }
  if (skipped.length)
    console.log('::warning::Hosted runner unavailable after three retries: ' + skipped.join(', '));
  const summary = [
    '### Desktop build round ' + round,
    'Ready: ' + (ready.join(', ') || 'none'),
    'Retry: ' + (retry.map((entry) => entry.name).join(', ') || 'none'),
    'Skipped after three retries: ' + (skipped.join(', ') || 'none'),
  ];
  await appendFile(env.GITHUB_STEP_SUMMARY, summary.join('\n\n') + '\n');
  await appendFile(
    env.GITHUB_OUTPUT,
    [
      'matrix=' + JSON.stringify({ include: retry }),
      'retry=' + (retry.length > 0),
      'partial=' + (skipped.length > 0),
      'mac=' + ready.some((name) => name.startsWith('macos-')),
      'both_mac=' + (ready.includes('macos-intel') && ready.includes('macos-arm64')),
      'ready=' + JSON.stringify(ready),
      '',
    ].join('\n'),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await inspect(process.env);
