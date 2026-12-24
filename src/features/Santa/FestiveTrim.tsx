import * as stylex from '@stylexjs/stylex';
import { memo } from 'react';

import { bauble, ornaments, sprig, star } from './festiveArt';
import { santa } from './tokens.stylex';

const reduced = '@media (prefers-reduced-motion: reduce)';
const compact = '@container (width < 692px)';
const lightUp = stylex.keyframes({
  '0%, 100%': { opacity: 0, transform: 'scale(.7)' },
  '40%': { opacity: 1, transform: 'scale(1)' },
});
const turn = stylex.keyframes({
  '0%': { transform: 'rotate(0)' },
  '30%': { transform: 'rotate(-4deg)' },
  '68%': { transform: 'rotate(2deg)' },
  '100%': { transform: 'rotate(0)' },
});
const crown = stylex.keyframes({
  from: { opacity: 0, transform: 'scale(.6) rotate(-24deg)' },
  to: { opacity: 1, transform: 'scale(1) rotate(0)' },
});

const s = stylex.create({
  left: { left: 0 },
  right: { right: 0, transform: 'scaleX(-1)' },
  fixed: {
    position: 'absolute',
    top: 0,
    display: 'block',
    height: 'auto',
    pointerEvents: 'none',
    userSelect: 'none',
  },
  welcome: {
    width: {
      default: 'min(20%, 35dvh, 420px)',
      [compact]: 'min(38%, 180px)',
    },
  },
  chat: { width: 'min(30%, 220px)' },
  gift: { width: 'min(27%, 118px)' },
  spruce: { color: santa.spruce },
  spruceShade: { color: santa.spruceShade },
  gold: { color: santa.gold },
  candle: { color: santa.candle },
  berry: { color: santa.berry },
  fur: { color: santa.fur },
  lit: {
    opacity: 0,
    transformBox: 'fill-box',
    transformOrigin: 'center',
    animationName: { default: lightUp, [reduced]: 'none' },
    animationTimingFunction: 'ease-out',
    animationDuration: '260ms',
  },
  second: { animationDelay: '50ms' },
  third: { animationDelay: '100ms' },
  fourth: { animationDelay: '150ms' },
  chime: {
    transformOrigin: '0 0',
    animationName: { default: turn, [reduced]: 'none' },
    animationDuration: '300ms',
    animationTimingFunction: 'ease-out',
  },
  star: {
    position: 'absolute',
    width: '15%',
    left: '23.9%',
    top: '-3.4%',
    pointerEvents: 'none',
    animationName: { default: crown, [reduced]: 'none' },
    animationTimingFunction: 'ease-out',
    animationDuration: '300ms',
  },
});

// Each bulb is perpendicular to its wire. Both ends of the short strand
// attach to the top edge of the conversation.
const lamps = [
  { long: [164, 58, -4], short: [30, 26, -36], tint: s.gold, delay: null },
  { long: [220, 56, 10], short: [88, 55, -14], tint: s.berry, delay: s.second },
  { long: [275, 43, 19], short: [148, 55, 14], tint: s.gold, delay: s.third },
  { long: [326, 20, 26], short: [206, 26, 36], tint: s.spruce, delay: s.fourth },
] as const;

function Lights({ on, short }: { on: boolean; short: boolean }) {
  return (
    <g {...stylex.props(s.spruceShade)}>
      <path
        d={short ? 'M0 0Q118 118 236 0' : 'M0 0Q180 118 360 0'}
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
      />
      {lamps.map((lamp) => {
        const [x, y, angle] = short ? lamp.short : lamp.long;
        const { tint, delay } = lamp;
        return (
          <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
            <rect height={10} rx={2} width={10} x={-5} y={-2} />
            <path {...stylex.props(tint)} d="M-5 7H5C12 17 6 29 0 29S-12 17-5 7Z" />
            <ellipse {...stylex.props(s.fur)} cx={-3} cy={14} opacity={0.8} rx={1.5} ry={3} />
            {on && (
              <g {...stylex.props(s.candle, s.lit, delay)}>
                <circle cy={17} opacity={0.32} r={19} />
                <ellipse cy={17} rx={7} ry={10} />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

function Corner({ right, active }: { active: boolean; right: boolean }) {
  const { ball, star: point } = ornaments(right);
  return (
    <>
      <g transform={`translate(${ball[0]} 0)`}>
        <g {...stylex.props(active && s.chime)}>
          <rect {...stylex.props(s.gold)} height={ball[1] - 24} width={2} x={-1} />
          <g transform={`translate(0 ${ball[1]})`}>
            {bauble.map(([tone, path]) => (
              <path {...stylex.props(s[tone])} d={path} key={path} />
            ))}
          </g>
        </g>
      </g>
      <g transform={`translate(${point[0]} 0)`}>
        <g {...stylex.props(s.gold, active && s.chime)}>
          <rect height={point[1] - 20} width={2} x={-1} />
          <path d={star} transform={`translate(0 ${point[1]})`} />
        </g>
      </g>
      {sprig.map(([tone, path]) => (
        <path {...stylex.props(s[tone])} d={path} key={path} />
      ))}
    </>
  );
}

// Changes to the draft and individual stream tokens must not restart the lights.
export const FestiveTrim = memo(
  ({ variant, cue }: { cue?: string | number; variant: 'welcome' | 'chat' | 'gift' }) => {
    const active = variant === 'gift' || !!cue;
    return (
      <>
        {(['left', 'right'] as const).map((side) => (
          <svg
            aria-hidden
            data-santa-trim={variant}
            fill="currentColor"
            focusable="false"
            key={side}
            viewBox={
              variant === 'gift' ? '0 0 160 168' : variant === 'chat' ? '0 0 236 99' : '0 0 360 168'
            }
            {...stylex.props(s.fixed, s[side], s[variant])}
          >
            <g key={cue || 'idle'}>
              {variant !== 'gift' && <Lights on={active} short={variant === 'chat'} />}
              {variant !== 'chat' && <Corner active={active} right={side === 'right'} />}
            </g>
          </svg>
        ))}
      </>
    );
  },
);

export function TreeStar() {
  return (
    <svg aria-hidden focusable="false" viewBox="-25 -25 50 50" {...stylex.props(s.star, s.gold)}>
      <path d={star} fill="currentColor" />
    </svg>
  );
}
