import * as stylex from '@stylexjs/stylex';
import { memo } from 'react';

import { sx } from '@/styles/sx';

// Illustrations are looked up by file name in ./art (see the art brief).
const files = import.meta.glob<string>(
  './art/{santa-*,tree-*,prize-*,move-*,reindeer-snitch}.webp',
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
);
// Hono serves the document while Vite serves modules and their assets, so
// resolve against this module rather than the page origin.
const urls = new Map(
  Object.entries(files).map(([path, url]) => [
    path.slice('./art/'.length).replace(/\.(webp|png)$/, ''),
    new URL(url, import.meta.url).href,
  ]),
);

/** The first available file among the names, in order of preference. */
export const artUrl = (...names: string[]) => names.map((name) => urls.get(name)).find(Boolean);

const s = stylex.create({
  image: {
    display: 'block',
    objectFit: 'contain',
    flexShrink: 0,
    pointerEvents: 'none',
    userSelect: 'none',
  },
  avatar: { borderRadius: '50%' },
  size: (width: string | number, height: string | number) => ({ width, height }),
});

interface ArtProps {
  className?: string;
  height: number | string;
  label?: string;
  name: string;
  width: number | string;
}

export const SantaArt = memo(({ name, width, height, label, className }: ArtProps) => {
  const src = artUrl(name);
  if (!src) return null;
  return (
    <img
      {...sx(s.image, s.size(width, height), className)}
      alt={label ?? ''}
      data-santa-art={name}
      draggable={false}
      src={src}
    />
  );
});

export const SantaAvatar = memo(({ size = 36 }: { size?: number }) => (
  <SantaArt {...stylex.props(s.avatar)} height={size} name="santa-avatar" width={size} />
));
