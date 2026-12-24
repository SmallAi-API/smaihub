// Pure rules of the "make Santa hand over the gift" game. The model decides
// when Santa gives in; the server only guarantees the ten-turn ceiling.

export const santaMoods = [
  'smug',
  'amused',
  'suspicious',
  'bargaining',
  'softening',
  'caring',
  'defeated',
] as const;
export const santaVariants = ['snowcap', 'note', 'card', 'tag'] as const;
export const santaStyles = [
  'humor',
  'wit',
  'trade',
  'cute',
  'sincere',
  'roleplay',
  'tech',
  'direct',
  'mixed',
] as const;
export type SantaMood = (typeof santaMoods)[number];
export type SantaVariant = (typeof santaVariants)[number];
export type SantaStyle = (typeof santaStyles)[number];
export type GiftKind = 'quota' | 'plus' | 'discount';

// The grip only drives the illustration. A Santa who has not given in keeps
// at least a fingertip on the box so the picture never contradicts the result.
export function displayGrip(raw: number, finished: boolean) {
  if (finished) return 0;
  if (!Number.isFinite(raw)) return 60;
  return Math.min(100, Math.max(5, Math.round(raw)));
}

export function dominantStyle(styles: (string | undefined)[]): SantaStyle {
  const seen = styles.filter(
    (style): style is SantaStyle => !!style && (santaStyles as readonly string[]).includes(style),
  );
  if (!seen.length) return 'mixed';
  const counts = new Map<SantaStyle, number>();
  for (const style of seen) counts.set(style, (counts.get(style) ?? 0) + 1);
  // Ties go to the latest move: it is what finally won the gift.
  let best: SantaStyle = seen.at(-1)!;
  for (const [style, count] of counts) if (count > (counts.get(best) ?? 0)) best = style;
  if (counts.size >= 4 && (counts.get(best) ?? 0) * 2 < seen.length) return 'mixed';
  return best;
}

export const fallbackConcession = '好吧好吧……你赢了，拿去吧，别告诉驯鹿我这么好说话。';

const fallbackLines: Record<GiftKind, string> = {
  discount: '全场 66 折，连订阅也算上，这可是我从北极财务那儿磨来的。',
  plus: '7 天 Plus，够你把想试很久的那件事好好试一遍。',
  quota: '12.25 额度，正好是圣诞节的日子，慢慢用。',
};
export const fallbackGiftLine = (kind: GiftKind) => fallbackLines[kind];
