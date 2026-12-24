import { describe, expect, it } from 'vitest';

import { canUnwrap, pullDistance, requireOpenedGift } from './unwrap';

describe('Santa ribbon', () => {
  it('respects the same physical threshold on narrow and wide screens', () => {
    for (const width of [238, 428]) {
      expect(pullDistance(-100, width)).toBe(0);
      expect(pullDistance(width * 2, width)).toBe(1);
      expect(canUnwrap(pullDistance(width * 0.5, width), false)).toBe(false);
      expect(canUnwrap(pullDistance(width * 0.64, width), false)).toBe(true);
    }
  });
  it('returns home on cancellation, short swipes or no layout', () => {
    expect(canUnwrap(1, true)).toBe(false);
    expect(canUnwrap(0.71, false)).toBe(false);
    expect(canUnwrap(0.72, false)).toBe(true);
    expect(pullDistance(100, 0)).toBe(0);
  });
  it('does not reveal anything on an unconfirmed open, even with a saved letter', async () => {
    const opened = { complete: true, gift: { code: 'TEST-ONLY', kind: 'quota' } };
    await expect(requireOpenedGift(async () => opened)).resolves.toBe(opened);
    await expect(requireOpenedGift(async () => ({ ...opened, gift: null }))).rejects.toThrow();
    await expect(requireOpenedGift(async () => ({ ...opened, complete: false }))).rejects.toThrow();
    await expect(
      requireOpenedGift(async () => {
        throw new Error('offline');
      }),
    ).rejects.toThrow('offline');
  });
});
