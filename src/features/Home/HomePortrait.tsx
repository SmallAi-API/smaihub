import * as stylex from '@stylexjs/stylex';
import { memo } from 'react';

import { sx } from '@/styles/sx';

import AnimatedCharacters from './AnimatedCharacters';
import { useCharacterMood } from './AnimatedCharacters/useCharacterMood';
import { CHARACTERS_HEIGHT, CHARACTERS_WIDTH, HOME_PORTRAIT_INSET } from './portraitFraming';

const styles = stylex.create({
  frame: {
    pointerEvents: 'auto',
    position: 'absolute',
    insetBlockEnd: 'var(--home-portrait-overlap)',
    transformOrigin: { 'default': 'bottom right', ':dir(rtl)': 'bottom left' },
    transform: 'scale(var(--home-portrait-scale))',
  },
  root: { pointerEvents: 'none', position: 'relative', height: '100%' },
});

interface HomePortraitProps {
  /** Set while the composer holds a draft, so the characters react to typing. */
  isTyping?: boolean;
}

const HomePortrait = memo<HomePortraitProps>(({ isTyping }) => {
  const { mood } = useCharacterMood({ isDrafting: Boolean(isTyping) });

  return (
    <div aria-hidden className={stylex.props(styles.root).className}>
      <div
        {...sx(styles.frame, {
          insetInlineEnd: HOME_PORTRAIT_INSET,
          width: CHARACTERS_WIDTH,
          height: CHARACTERS_HEIGHT,
        })}
      >
        <AnimatedCharacters mood={mood} />
      </div>
    </div>
  );
});

export default HomePortrait;
