import { describe, expect, it } from 'vitest';

import { displayGrip, dominantStyle, fallbackGiftLine } from './showdown';

describe('Santa showdown rules', () => {
  it('keeps a fingertip on the box until Santa gives in', () => {
    expect(displayGrip(130, false)).toBe(100);
    expect(displayGrip(0, false)).toBe(5);
    expect(displayGrip(42.6, false)).toBe(43);
    expect(displayGrip(Number.NaN, false)).toBe(60);
    expect(displayGrip(80, true)).toBe(0);
  });
  it('names the winning style, preferring the final move on ties', () => {
    expect(dominantStyle([])).toBe('mixed');
    expect(dominantStyle([undefined, 'bogus'])).toBe('mixed');
    expect(dominantStyle(['tech', 'tech', 'humor'])).toBe('tech');
    expect(dominantStyle(['tech', 'humor'])).toBe('humor');
    expect(dominantStyle(['tech', 'humor', 'cute', 'wit', 'trade'])).toBe('mixed');
  });
  it('has a fallback line for every prize', () => {
    for (const kind of ['quota', 'plus', 'discount'] as const)
      expect(fallbackGiftLine(kind)).toBeTruthy();
  });
});
