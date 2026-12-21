import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const dockerfile = readFileSync(path.resolve(import.meta.dirname, '../Dockerfile'), 'utf8');

describe('Docker workspace manifests', () => {
  it('copies the server and Workbench manifests before installing the workspace', () => {
    const installIdx = dockerfile.search(/\n\s+pnpm (?:i|install)\b/);
    expect(installIdx).toBeGreaterThan(-1);
    for (const app of ['server', 'workbench']) {
      const copyIdx = dockerfile.indexOf('COPY apps/' + app + '/package.json');
      expect(copyIdx).toBeGreaterThan(-1);
      expect(copyIdx).toBeLessThan(installIdx);
    }
  });
});
