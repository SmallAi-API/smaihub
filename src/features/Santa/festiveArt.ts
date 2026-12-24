// Shared geometry for the inline ornaments and the downloadable chat image.
// The two hanging threads sit behind the sprig. The corner spans 160 × 168.
export const sprig = [
  ['spruceShade', 'M-8 -5H68L28 19 16 53-8 76Z'],
  ['spruce', 'M20 17Q37 -9 72 -2L61 5Q94 -2 116 19L89 20 95 29Q61 35 20 17Z'],
  ['spruceShade', 'M25 14Q65 6 103 17Q59 13 25 20Z'],
  ['spruce', 'M16 13Q28 47 15 65L11 56Q10 80 -5 95V12Z'],
  [
    'spruceShade',
    'M17 18L88 64 86 68 13 21Z M42 35L47 12 52 13 47 38Z M55 44L69 21 74 23 60 47Z M71 54L88 40 92 44 75 58Z',
  ],
  [
    'spruce',
    'M41 34L45 36 40 64 34 62Z M56 43L61 45 54 74 48 73Z M72 53L77 56 70 80 65 79Z M84 62L103 58 104 63 90 66 97 79 92 81 81 65Z',
  ],
  [
    'berry',
    'M6 26a11 11 0 1 0 22 0 11 11 0 1 0 -22 0 M25 13a10 10 0 1 0 20 0 10 10 0 1 0 -20 0 M26 35a9 9 0 1 0 18 0 9 9 0 1 0 -18 0',
  ],
  [
    'fur',
    'M12 22a2.3 2.3 0 1 0 4.6 0 2.3 2.3 0 1 0 -4.6 0 M30 10a2.2 2.2 0 1 0 4.4 0 2.2 2.2 0 1 0 -4.4 0',
  ],
] as const;

export const bauble = [
  ['gold', 'M-7 -29H7V-20H-7Z'],
  ['berry', 'M-24 0a24 24 0 1 0 48 0 24 24 0 1 0 -48 0'],
  [
    'fur',
    'M-24 -1L-16 -8 -8 -1 0 -8 8 -1 16 -8 24 -1 23.5 4.8 16 -2 8 5 0 -2 -8 5 -16 -2 -23.5 4.8Z',
  ],
  ['candle', 'M-22 9H22L20 12H-20Z'],
] as const;

export const star = 'M0 -24 7 -8 24 -6 11 6 15 23 0 14 -15 23 -11 6 -24 -6 -7 -8Z';

export const ornaments = (right: boolean) =>
  right
    ? ({ ball: [121, 101], star: [54, 139] } as const)
    : ({ ball: [54, 139], star: [121, 101] } as const);
