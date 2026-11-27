import { describe, expect, it } from 'vitest';

import { providerCardDeclaresEffort } from './index';

describe('providerCardDeclaresEffort', () => {
  it('is true for a bundled card that declares an effort spec', () => {
    expect(providerCardDeclaresEffort('smai', 'gpt-6.2-sol')).toBe(true);
    expect(providerCardDeclaresEffort('newapi', 'gpt-5.1-codex-high')).toBe(true);
  });

  it('is false for a bundled card without an effort spec', () => {
    expect(providerCardDeclaresEffort('smai', 'gpt-image-2.6-flare')).toBe(false);
  });

  it('is false for a model without a bundled card', () => {
    expect(providerCardDeclaresEffort('my-provider', 'remote-model')).toBe(false);
  });

  it('is true for LobeHub, whose cards are managed server-side', () => {
    expect(providerCardDeclaresEffort('lobehub', 'any-model')).toBe(true);
  });
});
