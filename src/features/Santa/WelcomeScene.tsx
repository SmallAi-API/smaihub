import * as stylex from '@stylexjs/stylex';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { TreeStar } from './FestiveTrim';
import { SantaArt } from './illustrations';
import { Stage } from './Showdown/Stage';
import { santaAudio } from './sound/engine';
import { santa } from './tokens.stylex';

const narrow = '@container (width < 660px)';
const tiny = '@container (width < 340px)';
const reduced = '@media (prefers-reduced-motion: reduce)';

const tilt = stylex.keyframes({
  '0%, 100%': { transform: 'none' },
  '35%': { transform: 'rotate(-6deg) scale(1.04)' },
  '70%': { transform: 'rotate(2deg)' },
});

const s = stylex.create({
  intro: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: { default: 'row', [narrow]: 'column' },
    gap: { default: '6%', [narrow]: 8 },
  },
  scene: {
    position: 'relative',
    flexShrink: 0,
    width: { default: 'min(41%, 43dvh)', [narrow]: 'min(55%, clamp(116px, 29dvh - 48px, 224px))' },
    aspectRatio: '1.27',
  },
  santa: { position: 'absolute', right: '7%', top: '9%', width: '62%' },
  tree: { position: 'absolute', left: '2%', top: '1%', filter: santa.treeFilter },
  greeting: {
    width: { default: '51%', [narrow]: '100%' },
    textAlign: { default: 'start', [narrow]: 'center' },
    overflowWrap: 'anywhere',
  },
  headline: {
    margin: 0,
    fontSize: { default: 'clamp(28px, 4.9cqi, 68px)', [narrow]: 'clamp(22px, 7cqi, 30px)' },
    lineHeight: 1.28,
    fontWeight: 750,
    letterSpacing: '-0.03em',
    textWrap: 'balance',
  },
  accent: { color: santa.red },
  speech: {
    fontSize: { default: 'clamp(16px, 1.9cqi, 24px)', [narrow]: 14 },
    lineHeight: 1.7,
    margin: 0,
    marginTop: { default: 'clamp(12px, 1.8cqi, 28px)', [narrow]: 8 },
    whiteSpace: 'pre-line',
    textWrap: 'pretty',
  },
  moves: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'repeat(3,minmax(0,1fr))',
      [narrow]: 'repeat(2,minmax(0,1fr))',
    },
    gap: { default: 'clamp(12px, 1.35cqi, 20px)', [narrow]: 8 },
  },
  move: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: { default: 'clamp(4px, .6cqi, 10px)', [narrow]: 4 },
    paddingBlock: 12,
    paddingInlineStart: { default: '6%', [tiny]: '5%' },
    paddingInlineEnd: { default: '40%', [tiny]: '34%' },
    minHeight: {
      default: 'clamp(92px, min(18dvh - 32px, 15cqi), 188px)',
      [narrow]: 'clamp(68px, 10.5dvh, 96px)',
    },
    overflow: 'hidden',
    overflowWrap: 'anywhere',
    textAlign: 'start',
    font: 'inherit',
    cursor: 'pointer',
    borderWidth: 0,
    borderRadius: { default: 16, [narrow]: 12 },
    outlineOffset: 2,
    outlineColor: santa.pine,
    outlineStyle: { 'default': 'none', ':focus-visible': 'solid' },
    outlineWidth: 2,
    boxShadow: { 'default': 'none', ':hover': 'inset 0 0 0 1px currentColor' },
    transform: { ':active': { default: 'scale(.985)', [reduced]: 'none' } },
    transitionProperty: { default: 'box-shadow, transform', [reduced]: 'none' },
    transitionDuration: '160ms',
  },
  selected: { boxShadow: `inset 0 0 0 2px ${santa.red}` },
  name: {
    lineHeight: 1.35,
    fontWeight: 650,
    fontSize: { default: 'clamp(16px, 2cqi, 26px)', [narrow]: 'clamp(14px, 4.4cqi, 18px)' },
  },
  hint: { fontSize: { default: 'clamp(13px, 1.4cqi, 17px)', [narrow]: 12 }, lineHeight: 1.4 },
  illustration: {
    position: 'absolute',
    insetInlineEnd: '1%',
    top: '8%',
    maxWidth: { default: '38%', [tiny]: '32%' },
    filter: santa.artFilter,
  },
  chosen: {
    animationName: { default: tilt, [reduced]: 'none' },
    animationDuration: '300ms',
    animationTimingFunction: 'ease-out',
    transformOrigin: '50% 80%',
  },
  grounded: { top: '12%', objectPosition: 'center bottom' },
  antlers: { filter: santa.reindeerFilter },
  cookie: { color: santa.cookieInk, backgroundColor: santa.cookie },
  reindeer: { color: santa.reindeerInk, backgroundColor: santa.reindeer },
  riddle: { color: santa.riddleInk, backgroundColor: santa.riddle },
  elf: { color: santa.elfInk, backgroundColor: santa.elf },
  heart: { color: santa.heartInk, backgroundColor: santa.heart },
  direct: { color: santa.directInk, backgroundColor: santa.direct },
});

const WelcomeScene = memo(({ selected }: { selected?: string }) => {
  const { t } = useTranslation('home');
  const title = t('santa.headline');
  const accent = t('santa.headlineAccent');
  return (
    <div {...stylex.props(s.intro)}>
      <div {...stylex.props(s.scene)} aria-label={t('santa.sceneAlt')} role="img">
        <div {...stylex.props(s.santa)}>
          <Stage glance={!!selected} pose="peek" />
        </div>
        <SantaArt {...stylex.props(s.tree)} height="100%" name="tree-whisper" width="59%" />
        {selected && <TreeStar key={selected} />}
      </div>
      <div {...stylex.props(s.greeting)}>
        <h1 {...stylex.props(s.headline)}>
          {title.endsWith(accent) && accent ? (
            <>
              {title.slice(0, -accent.length)}
              <span {...stylex.props(s.accent)}>{accent}</span>
            </>
          ) : (
            title
          )}
        </h1>
        <p {...stylex.props(s.speech)}>{t('santa.greeting')}</p>
      </div>
    </div>
  );
});
export default WelcomeScene;

const suggestions = [
  ['cookie', 'move-cookie', s.cookie],
  ['reindeer', 'reindeer-snitch', s.reindeer],
  ['riddle', 'move-riddle', s.riddle],
  ['elf', 'move-elf', s.elf],
  ['heart', 'move-heart', s.heart],
  ['direct', 'move-direct', s.direct],
] as const;

export const Moves = memo(
  ({
    onChoose,
    selected,
    disabled,
  }: {
    disabled?: boolean;
    onChoose: (draft: string) => void;
    selected?: string;
  }) => {
    const { t } = useTranslation('home');
    return (
      <div {...stylex.props(s.moves)} data-testid="santa-moves">
        {suggestions.map(([key, art, tone]) => {
          const draft = t(`santa.${key}`);
          const grounded = key === 'heart' || key === 'elf' || key === 'reindeer';
          return (
            <button
              aria-pressed={selected === draft}
              disabled={disabled}
              key={key}
              title={draft}
              type="button"
              {...stylex.props(s.move, tone, selected === draft && s.selected)}
              onClick={() => {
                santaAudio.play('tap');
                onChoose(draft);
              }}
            >
              <span {...stylex.props(s.name)}>{t(`santa.${key}Label`)}</span>
              <span {...stylex.props(s.hint)}>{t(`santa.${key}Hint`)}</span>
              <SantaArt
                {...stylex.props(
                  s.illustration,
                  selected === draft && s.chosen,
                  grounded && s.grounded,
                  key === 'reindeer' && s.antlers,
                )}
                height={grounded ? '90%' : '84%'}
                name={art}
                width="38%"
              />
            </button>
          );
        })}
      </div>
    );
  },
);
