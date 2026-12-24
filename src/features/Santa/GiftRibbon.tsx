import { Button, Icon } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';
import { ArrowRight } from 'lucide-react';
import { type PointerEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { santaAudio } from './sound/engine';
import { santa } from './tokens.stylex';
import { canUnwrap, pullDistance } from './unwrap';

const reduced = '@media (prefers-reduced-motion: reduce)';
const styles = stylex.create({
  track: {
    position: 'relative',
    containerType: 'inline-size',
    display: 'block',
    width: 'min(100%, 320px)',
    height: 56,
    touchAction: 'pan-y pinch-zoom',
    userSelect: 'none',
    borderRadius: 999,
    padding: 0,
    backgroundColor: santa.paper,
    cursor: { 'default': 'grab', ':active': 'grabbing' },
    color: santa.ink,
  },
  paper: {
    position: 'absolute',
    inset: 0,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: santa.button,
    transitionProperty: 'clip-path',
    transitionDuration: { default: '200ms', [reduced]: '0s' },
    transitionTimingFunction: 'ease-out',
  },
  stripes: {
    position: 'absolute',
    insetBlock: 0,
    right: 0,
    width: 46,
    backgroundImage: `linear-gradient(115deg, transparent 30%, ${santa.fur} 30% 39%, transparent 39% 46%, ${santa.candle} 46% 50%, transparent 50% 57%, ${santa.fur} 57% 66%, transparent 66%)`,
    pointerEvents: 'none',
  },
  tag: {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    insetBlock: 0,
    insetInline: 52,
    fontSize: 14,
    fontWeight: 600,
    color: santa.fur,
    whiteSpace: 'normal',
    lineHeight: 1.2,
  },
  pull: {
    display: 'grid',
    placeItems: 'center',
    borderRadius: '50%',
    backgroundColor: santa.fur,
    color: santa.button,
    position: 'absolute',
    width: 44,
    fontSize: 20,
    height: 44,
    left: 6,
    top: 6,
    transitionProperty: 'transform',
    transitionTimingFunction: 'ease-out',
    transitionDuration: { default: '200ms', [reduced]: '0s' },
  },
  held: { transitionDuration: '0s' },
  tear: (clipPath: string) => ({ clipPath }),
  position: (transform: string) => ({ transform }),
  inside: { pointerEvents: 'none', fontSize: 14, fontWeight: 600 },
});

// Preserve the Prestige UI gesture (gift-art.LICENSE.txt) with the campaign's own art.
// No reward is rendered under the paper before the server confirms the opening.
export default function GiftRibbon({ busy, onOpen }: { busy: boolean; onOpen: () => void }) {
  const { t } = useTranslation('home');
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const grip = useRef<{ id: number; start: number; width: number } | null>(null);
  const swiped = useRef(false);
  const drag = (e: PointerEvent<HTMLElement>) => {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return 0;
    return pullDistance(e.clientX - g.start, g.width);
  };
  const finish = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    if (grip.current?.id !== e.pointerId) return;
    const commit = canUnwrap(drag(e), cancelled);
    swiped.current ||= cancelled || Math.abs(e.clientX - grip.current.start) > 5;
    grip.current = null;
    setDragging(false);
    setProgress(0);
    if (commit && !busy) onOpen();
  };
  const p = busy ? 1 : progress;
  return (
    <Button
      {...stylex.props(styles.track)}
      aria-label={t('santa.slide')}
      data-testid="santa-ribbon"
      disabled={busy}
      title={t(busy ? 'santa.opening' : 'santa.slide')}
      type="text"
      onLostPointerCapture={(e) => finish(e, true)}
      onPointerCancel={(e) => finish(e, true)}
      onPointerUp={(e) => finish(e, false)}
      onClick={(event) => {
        if ((event.detail === 0 || !swiped.current) && !busy) onOpen();
      }}
      onPointerDown={(e) => {
        // Motion can synthesize a pointer press for keyboard activation.
        // Only a physical contact has an active pointer to capture.
        if (!e.isPrimary || e.button !== 0 || busy || grip.current || !e.buttons) return;
        const width = e.currentTarget.getBoundingClientRect().width;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'NotFoundError') return;
          throw error;
        }
        swiped.current = false;
        grip.current = { id: e.pointerId, start: e.clientX, width };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (grip.current?.id === e.pointerId) {
          swiped.current ||= Math.abs(e.clientX - grip.current.start) > 5;
          setProgress(drag(e));
          santaAudio.play('ribbon');
        }
      }}
    >
      <span aria-hidden {...stylex.props(styles.inside)}>
        {t(busy ? 'santa.opening' : 'santa.inside')}
      </span>
      <span
        aria-hidden
        {...stylex.props(
          styles.paper,
          dragging && styles.held,
          styles.tear(`inset(0 0 0 ${100 * p}%)`),
        )}
      >
        <span {...stylex.props(styles.stripes)} />
        <span {...stylex.props(styles.tag)}>{t('santa.slide')}</span>
      </span>
      <span
        aria-hidden
        {...stylex.props(
          styles.pull,
          dragging && styles.held,
          styles.position(`translateX(calc((100cqi - 56px) * ${p}))`),
        )}
      >
        <Icon icon={ArrowRight} />
      </span>
    </Button>
  );
}
