// How Santa holds the present, from a hug to handing it over.
export type GripPose = 'hug' | 'loose' | 'fingertips' | 'hover' | 'given' | 'aside';

export function gripPose(grip: number | undefined, mood?: string): GripPose {
  // A caring Santa has set the game aside and the gift beside him.
  if (mood === 'caring') return 'aside';
  const value = grip ?? 100;
  if (value <= 0) return 'given';
  if (value < 20) return 'hover';
  if (value < 50) return 'fingertips';
  if (value < 80) return 'loose';
  return 'hug';
}

const order: GripPose[] = ['hug', 'loose', 'fingertips', 'hover', 'given'];

// A step toward the guest deserves a small sound; a tightening grip does not.
export const loosened = (from: GripPose, to: GripPose) =>
  order.indexOf(to) > order.indexOf(from) && from !== 'aside';
