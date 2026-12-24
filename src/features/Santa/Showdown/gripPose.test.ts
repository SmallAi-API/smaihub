import { describe, expect, it } from 'vitest';

import { gripPose, loosened } from './gripPose';

describe('Santa grip pose', () => {
  it('maps the grip to a picture without numbers', () => {
    expect(gripPose(undefined)).toBe('hug');
    expect(gripPose(100)).toBe('hug');
    expect(gripPose(79)).toBe('loose');
    expect(gripPose(49)).toBe('fingertips');
    expect(gripPose(19)).toBe('hover');
    expect(gripPose(0)).toBe('given');
    expect(gripPose(90, 'caring')).toBe('aside');
  });
  it('only celebrates a loosening grip', () => {
    expect(loosened('hug', 'loose')).toBe(true);
    expect(loosened('fingertips', 'loose')).toBe(false);
    expect(loosened('aside', 'given')).toBe(false);
  });
});
