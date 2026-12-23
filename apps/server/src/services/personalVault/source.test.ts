import { describe, expect, it, vi } from 'vitest';

import { usesPersonalVault } from './source';

const flags = vi.hoisted(() => ({ business: false, source: undefined as string | undefined }));
vi.mock('@/envs/app', () => ({
  appEnv: {
    get SMAIHUB_PERSONAL_VAULT() {
      return flags.source;
    },
  },
}));
vi.mock('@lobechat/business-const', () => ({
  get ENABLE_BUSINESS_FEATURES() {
    return flags.business;
  },
}));

describe('credential source selection', () => {
  it.each([
    [false, undefined, true],
    [true, undefined, false],
    [false, 'market', false],
    [true, 'local', true],
  ] as const)('business=%s, source=%s', (business, source, local) => {
    flags.business = business;
    flags.source = source;
    expect(usesPersonalVault()).toBe(local);
    expect(usesPersonalVault('workspace')).toBe(false);
  });
});
