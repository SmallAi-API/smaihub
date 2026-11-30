import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import YAML from 'yaml';

const actionPath = new URL('../actions/desktop-build-setup/action.yml', import.meta.url);
const desktopLockfilePath = new URL('../../apps/desktop/pnpm-lock.yaml', import.meta.url);
const repository = fileURLToPath(new URL('../..', import.meta.url));
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';

for (const failures of [0, 1, 2, 3]) {
  test(`Bun setup handles ${failures} failed download attempts without hiding exhaustion`, async () => {
    const action = YAML.parse(
      await readFile(new URL('../actions/setup-env/action.yml', import.meta.url), 'utf8'),
    );
    const steps = Object.fromEntries(
      action.runs.steps.filter((step) => step.id).map((step) => [step.id, { outcome: 'skipped' }]),
    );
    let attempts = 0;
    let failed = false;
    for (const step of action.runs.steps) {
      if (step.if && !runInNewContext(step.if.replaceAll(/^\$\{\{\s*|\s*\}\}$/g, ''), { steps }))
        continue;
      const isBun = step.uses === 'oven-sh/setup-bun@v2';
      if (isBun) {
        assert.equal(step.with['bun-version'], '${{ inputs.bun-version }}');
        attempts++;
      }
      const outcome = isBun && attempts <= failures ? 'failure' : 'success';
      if (step.id) steps[step.id] = { outcome };
      if (outcome === 'failure' && !step['continue-on-error']) {
        failed = true;
        break;
      }
    }
    assert.equal(attempts, Math.min(failures + 1, 3));
    assert.equal(failed, failures === 3);
  });
}

for (const failures of [0, 1, 2, 3]) {
  test(`Desktop dependency setup handles ${failures} failed installs and preserves arguments`, async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'desktop-install-retry-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const action = YAML.parse(await readFile(actionPath, 'utf8'));
    const install = action.runs.steps.find((step) => step.name === 'Install dependencies');
    const countPath = path.join(root, 'attempts').replaceAll('\\', '/');
    const result = spawnSync(
      bash,
      [
        '-c',
        `
        pnpm() {
          [[ "$#" == 5 && "$1" == install && "$2" == --node-linker=hoisted &&
            "$3" == --store-dir && "$4" == "$RUNNER_TEMP/pnpm-store" &&
            "$5" == --prefer-offline ]] || return 99
          local attempts=0
          if [[ -f "$ATTEMPT_FILE" ]]; then read -r attempts < "$ATTEMPT_FILE"; fi
          attempts=$((attempts + 1))
          echo "$attempts" > "$ATTEMPT_FILE"
          if ((attempts <= FAILURES)); then return 42; fi
        }
        sleep() { echo "retry delay: $1"; }
        export -f pnpm sleep
        ${install.run}
        `,
      ],
      {
        cwd: repository,
        encoding: 'utf8',
        env: {
          ...process.env,
          ATTEMPT_FILE: countPath,
          FAILURES: String(failures),
          GITHUB_WORKSPACE: repository.replaceAll('\\', '/'),
          RUNNER_TEMP: path.join(root, 'runner temp').replaceAll('\\', '/'),
        },
      },
    );
    assert.equal(result.status, failures === 3 ? 42 : 0, result.stdout + result.stderr);
    assert.equal(Number(await readFile(countPath, 'utf8')), Math.min(failures + 1, 3));
    const delays = [...result.stdout.matchAll(/retry delay: (\d+)/g)].map((match) =>
      Number(match[1]),
    );
    assert.deepEqual(delays, [15, 30].slice(0, Math.min(failures, 2)));
  });
}

test('restores a shared pnpm store before both desktop dependency installs', async () => {
  const { runs } = YAML.parse(await readFile(actionPath, 'utf8'));
  const cache = runs.steps.find((step) => step.uses?.startsWith('actions/cache@'));
  const rootInstall = runs.steps.find((step) => step.name === 'Install dependencies');
  const desktopInstall = runs.steps.find((step) => step.name === 'Install deps on Desktop');

  assert.ok(cache);
  assert.ok(runs.steps.indexOf(cache) < runs.steps.indexOf(rootInstall));
  assert.ok(runs.steps.indexOf(cache) < runs.steps.indexOf(desktopInstall));
  assert.equal(cache.with.path, '${{ runner.temp }}/pnpm-store');
  for (const install of [rootInstall, desktopInstall]) {
    assert.ok(install.run.includes('--store-dir "$RUNNER_TEMP/pnpm-store" --prefer-offline'));
  }
  assert.match(cache.with.key, /runner\.os.*runner\.arch/);
  assert.match(cache.with.key, /'package\.json'/);
  assert.match(cache.with.key, /'apps\/desktop\/pnpm-lock\.yaml'/);
  assert.doesNotMatch(cache.with.key, /'pnpm-lock\.yaml'/);
});

test('only clears workspace links that the frozen Desktop install can rebuild', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'desktop workspace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const desktop = 'apps/desktop';
  const reinstall = ['packages/utils', 'packages/business/const', 'apps/cli'];
  const preserve = [desktop, 'packages/context-engine', 'packages/model-runtime'];
  for (const project of [...reinstall, ...preserve]) {
    await mkdir(path.join(root, project, 'node_modules'), { recursive: true });
  }
  await writeFile(path.join(root, desktop, 'package.json'), '{}');
  await mkdir(path.join(root, '.github/scripts'), { recursive: true });
  await writeFile(
    path.join(root, '.github/scripts/retryCommand.sh'),
    '#!/usr/bin/env bash\n"$@"\n',
  );
  const { runs } = YAML.parse(await readFile(actionPath, 'utf8'));
  const install = runs.steps.find((step) => step.name === 'Install deps on Desktop');
  const result = spawnSync(
    bash,
    [
      '-c',
      `
      pnpm() {
        [[ "$(pwd -P)" == "$(cd "$GITHUB_WORKSPACE/apps/desktop" && pwd -P)" ]] || return 90
        if [[ "$*" == 'list --recursive --depth -1 --json' ]]; then
          printf '%s\\n' "$DESKTOP_PROJECTS"
          return
        fi
        [[ "$1" == install && "$2" == --frozen-lockfile ]] || return 91
        for project in ${reinstall.join(' ')}; do
          [[ ! -e "$GITHUB_WORKSPACE/$project/node_modules" ]] || return 92
        done
        for project in ${preserve.join(' ')}; do
          if [[ ! -d "$GITHUB_WORKSPACE/$project/node_modules" ]]; then
            echo "Lost dependency links for $project" >&2
            return 93
          fi
        done
        # Stop after inspecting the filesystem at the real installation boundary.
        return 42
      }
      export -f pnpm
      ${install.run}
      `,
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        DESKTOP_PROJECTS: JSON.stringify(
          [desktop, ...reinstall].map((project) => ({ path: path.join(root, project) })),
        ),
        GITHUB_ENV: path.join(root, 'github-env').replaceAll('\\', '/'),
        GITHUB_WORKSPACE: root.replaceAll('\\', '/'),
        RUNNER_TEMP: root.replaceAll('\\', '/'),
      },
    },
  );
  assert.equal(result.status, 42, result.stdout + result.stderr);
});

test('Desktop lockfile snapshots have matching package metadata', async () => {
  const lockfile = YAML.parse(await readFile(desktopLockfilePath, 'utf8'));
  const packageKeys = Object.keys(lockfile.packages ?? {});
  const missingMetadata = Object.keys(lockfile.snapshots ?? {}).filter(
    (snapshotKey) =>
      !packageKeys.some(
        (packageKey) => snapshotKey === packageKey || snapshotKey.startsWith(`${packageKey}(`),
      ),
  );

  assert.deepEqual(missingMetadata, []);
});
