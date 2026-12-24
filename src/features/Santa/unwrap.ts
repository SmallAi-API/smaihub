// Geometry of Prestige UI's Christmas Gift Button (428 × 76, bow travel 60 → 390).
export const pullDistance = (dx: number, width: number) =>
  width > 0 ? Math.min(1, Math.max(0, (dx * 428) / (330 * width))) : 0;

export const canUnwrap = (progress: number, cancelled: boolean) => !cancelled && progress >= 0.72;

export async function requireOpenedGift<T extends { complete: boolean; gift: unknown }>(
  open: () => Promise<T>,
): Promise<T> {
  const result = await open();
  if (!result.complete || !result.gift) throw new Error('STALE');
  return result;
}
