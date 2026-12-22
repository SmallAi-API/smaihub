import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import { embedComputerUseHelper } from './scripts/computerUseHelper.mjs';
import { uniquifyAppExecutableUuids } from './scripts/machoUuid.mjs';

const codesign = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', { spy: true });
vi.mock('./scripts/sparklePackaging.mjs', () => ({
  resolveSparklePackaging: () => ({ useSparkle: true }),
}));
vi.mock('./scripts/computerUseHelper.mjs', async (importOriginal) => ({
  ...(await importOriginal()),
  embedComputerUseHelper: vi.fn(),
}));
vi.mock('./scripts/machoUuid.mjs', () => ({
  uniquifyAppExecutableUuids: vi.fn(async () => [
    { changes: [], file: 'Contents/MacOS/smai.ai' },
    { changes: [], file: 'Contents/Frameworks/Helper.app/Contents/MacOS/Helper' },
  ]),
}));
vi.mock('electron-sparkle-updater/builder', async (importOriginal) => {
  const { adHocSignAfterPack } = await importOriginal();
  return { adHocSignAfterPack: (context) => adHocSignAfterPack(context, { exec: codesign }) };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('signs the complete Sparkle bundle after staging instead of signing the Intel launcher before its framework', async (t) => {
  vi.stubEnv('CSC_LINK', '');
  vi.stubEnv('CSC_IDENTITY_AUTO_DISCOVERY', 'false');
  vi.stubEnv('MAC_PROVISIONING_PROFILE', '');
  vi.stubEnv('UPDATE_CHANNEL', 'stable');
  vi.spyOn(os, 'arch').mockReturnValue('x64');
  vi.mocked(execSync).mockImplementation(() => {
    throw new Error('Electron Framework.framework: code object is not signed at all');
  });
  const { default: config } = await import('./electron-builder.mjs');
  const appOutDir = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop-signing-'));
  t.onTestFinished(() => fs.rm(appOutDir, { force: true, recursive: true }));
  const appPath = path.join(appOutDir, 'smai.ai.app');
  await fs.mkdir(path.join(appPath, 'Contents', 'Resources'), { recursive: true });

  await config.afterPack({
    appOutDir,
    electronPlatformName: 'darwin',
    packager: { appInfo: { productFilename: 'smai.ai' } },
  });

  expect(uniquifyAppExecutableUuids).toHaveBeenCalledBefore(embedComputerUseHelper);
  expect(embedComputerUseHelper).toHaveBeenCalledBefore(codesign);
  expect(codesign.mock.calls.map(([command, args]) => [command, ...args])).toEqual([
    ['codesign', '--force', '--deep', '--sign', '-', appPath],
    ['codesign', '--verify', '--deep', '--strict', appPath],
  ]);
});
