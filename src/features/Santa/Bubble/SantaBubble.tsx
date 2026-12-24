import { cssVar } from '@lobehub/ui/stylex/cssVar.stylex';
import * as stylex from '@stylexjs/stylex';
import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import MarkdownMessage from '@/features/Conversation/Markdown';

import { SantaArt, SantaAvatar } from '../illustrations';
import { type Mood } from '../mood';
import { santa } from '../tokens.stylex';
import { type BubbleVariant, normalizeVariant } from './variant';

const reduced = '@media (prefers-reduced-motion: reduce)';
const small = '@media (max-width: 600px)';
const rise = stylex.keyframes({
  from: { opacity: 0, transform: 'translateY(8px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});
const blink = stylex.keyframes({ '0%, 100%': { opacity: 1 }, '50%': { opacity: 0 } });

// Server variants retain their meaning without changing the Markdown layout.
const s = stylex.create({
  row: {
    display: 'flex',
    gap: 12,
    alignItems: 'flex-start',
    paddingBlock: 8,
    paddingInline: 4,
  },
  avatar: { flexShrink: 0, marginTop: 2 },
  column: {
    minWidth: 0,
    maxWidth: { default: '78%', [small]: '88%' },
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  name: { fontSize: 12, color: santa.red },
  bubble: {
    position: 'relative',
    minWidth: 120,
    marginTop: 4,
    paddingInline: 16,
    paddingBlock: 12,
    borderRadius: 16,
    borderStartStartRadius: 4,
    backgroundColor: santa.sheet,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: santa.line,
    color: cssVar.colorText,
    overflowWrap: 'anywhere',
    animationName: { default: rise, [reduced]: 'none' },
    animationDuration: '260ms',
    animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)',
    animationFillMode: 'both',
  },
  whisper: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopStyle: 'dashed',
    borderTopColor: santa.line,
    fontSize: 12,
    lineHeight: 1.6,
    color: santa.pine,
  },
  cursor: {
    display: 'inline-block',
    width: 2,
    height: '1em',
    verticalAlign: 'text-bottom',
    backgroundColor: santa.red,
    marginInlineStart: 2,
    animationName: { default: blink, [reduced]: 'none' },
    animationDuration: '900ms',
    animationIterationCount: 'infinite',
  },
});

interface Props {
  animated?: boolean;
  children?: ReactNode;
  leak?: string | null;
  mood?: Mood;
  streaming?: boolean;
  text: string;
  variant?: BubbleVariant | string;
}

export const SantaBubble = memo(
  ({ text, variant, mood, leak, streaming = false, animated = false, children }: Props) => {
    const { t } = useTranslation('home');
    return (
      <div {...stylex.props(s.row)} data-mood={mood} data-testid="santa-reply">
        <div {...stylex.props(s.avatar)}>
          <SantaAvatar size={36} />
        </div>
        <div {...stylex.props(s.column)}>
          <span {...stylex.props(s.name)}>{t('santa.title')}</span>
          <div {...stylex.props(s.bubble)} data-variant={normalizeVariant(variant)}>
            {children ?? (
              <MarkdownMessage animated={animated} enableStream={streaming}>
                {text}
              </MarkdownMessage>
            )}
            {streaming && <span aria-hidden {...stylex.props(s.cursor)} />}
            {leak && !streaming && (
              <div {...stylex.props(s.whisper)}>
                <SantaArt height={40} name="tree-whisper" width={36} />
                {t('santa.whisper', { leak })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);
