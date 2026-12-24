import * as stylex from '@stylexjs/stylex';
import { memo, useEffect } from 'react';

import { artUrl, SantaArt } from '../illustrations';
import { type Mood } from '../mood';
import { type GripPose, gripPose } from './gripPose';

export type StagePose = GripPose | 'peek';

const poses = ['peek', 'hug', 'loose', 'fingertips', 'hover', 'given', 'caring'];
let warmed = false;
const warm = () => {
  if (warmed || typeof Image === 'undefined') return;
  warmed = true;
  for (const pose of poses) {
    const url = artUrl(`santa-${pose}`);
    if (!url) continue;
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
  }
};

const reduced = '@media (prefers-reduced-motion: reduce)';
const fadeIn = stylex.keyframes({
  from: { opacity: 0, transform: 'scale(.97)' },
  to: { opacity: 1, transform: 'scale(1)' },
});
const chuckle = stylex.keyframes({
  '0%, 100%': { transform: 'rotate(0)' },
  '25%': { transform: 'rotate(-2deg)' },
  '75%': { transform: 'rotate(2deg)' },
});

const s = stylex.create({
  root: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  features: {
    position: 'absolute',
    inset: 0,
    transitionProperty: { default: 'transform', [reduced]: 'none' },
    transitionDuration: '200ms',
    transitionTimingFunction: 'ease-out',
  },
  glance: { transform: 'translate(1.2%, 1.3%)' },
  pose: {
    animationName: { default: fadeIn, [reduced]: 'none' },
    animationDuration: '420ms',
    animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)',
    animationFillMode: 'both',
  },
  talking: {
    animationName: { default: chuckle, [reduced]: 'none' },
    animationDuration: '420ms',
  },
});

const file = (pose: StagePose) => `santa-${pose === 'aside' ? 'caring' : pose}`;

// Santa's pose follows how tightly he still holds the gift; each pose fades in on change.
export const Stage = memo(
  ({
    glance,
    grip,
    mood,
    pose: fixed,
    talking,
  }: {
    glance?: boolean;
    grip?: number;
    mood?: Mood;
    pose?: StagePose;
    talking?: boolean;
  }) => {
    const pose = fixed ?? gripPose(grip, mood);
    useEffect(warm, []);
    return (
      <div {...stylex.props(s.root, talking && s.talking)} aria-hidden data-grip-pose={pose}>
        <SantaArt
          {...stylex.props(pose !== 'peek' && s.pose)}
          height="100%"
          key={pose}
          name={file(pose)}
          width="100%"
        />
        {pose === 'peek' && (
          <SantaArt
            {...stylex.props(s.features, glance && s.glance)}
            height="100%"
            name="santa-features"
            width="100%"
          />
        )}
      </div>
    );
  },
);
