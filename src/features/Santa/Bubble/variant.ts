export type BubbleVariant = 'snowcap' | 'note' | 'card' | 'tag';
const variants: readonly string[] = ['snowcap', 'note', 'card', 'tag'];

// Visits saved before the game existed carry no variant and use the default bubble.
export const normalizeVariant = (value: unknown): BubbleVariant =>
  typeof value === 'string' && variants.includes(value) ? (value as BubbleVariant) : 'snowcap';
