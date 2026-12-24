import { Button, Flexbox, Text, toast } from '@lobehub/ui';
import { cssVar } from '@lobehub/ui/stylex/cssVar.stylex';
import * as stylex from '@stylexjs/stylex';
import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FestiveTrim } from './FestiveTrim';
import GiftRibbon from './GiftRibbon';
import { SantaArt } from './illustrations';
import { santaAudio } from './sound/engine';
import { santa } from './tokens.stylex';

export type GiftKind = 'quota' | 'plus' | 'discount';
interface OpenedGift {
  code: string;
  kind: GiftKind;
  line?: string;
}
const reduced = '@media (prefers-reduced-motion: reduce)';
const small = '@media (max-width: 600px)';
const fade = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  wrapper: {
    position: 'relative',
    overflow: 'clip',
    marginInline: 'auto',
    marginBlock: 16,
    width: 'min(100%, 480px)',
  },
  box: { textAlign: 'center', paddingBlock: 12 },
  card: {
    position: 'relative',
    borderRadius: 16,
    backgroundColor: santa.paper,
    color: santa.ink,
    textAlign: 'center',
    overflowWrap: 'anywhere',
    overflow: 'hidden',
    borderTopWidth: 6,
    borderTopStyle: 'solid',
    borderTopColor: santa.button,
    boxShadow: `inset 0 0 0 1px ${santa.line}`,
    animationName: { default: fade, [reduced]: 'none' },
    animationDuration: '200ms',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
    paddingInline: { default: 24, [small]: 12 },
    paddingBlock: { default: 24, [small]: 16 },
  },
  title: { margin: 0, fontSize: 28, fontWeight: 700, lineHeight: 1.25, color: santa.red },
  signature: { color: santa.pine, fontSize: 14, fontWeight: 600 },
  quote: {
    margin: 0,
    fontSize: 16,
    lineHeight: 1.6,
    textWrap: 'balance',
  },
  prize: {
    width: '100%',
    boxSizing: 'border-box',
    display: 'grid',
    gridTemplateColumns: { default: '80px minmax(0,1fr)', [small]: '60px minmax(0,1fr)' },
    alignItems: 'center',
    gap: 12,
    paddingBlock: 16,
    paddingInline: 12,
    borderRadius: 12,
    backgroundColor: santa.sheet,
    textAlign: 'start',
  },
  reward: { width: '100%', height: 72 },
  prizeName: { fontSize: 12, color: cssVar.colorTextSecondary },
  value: {
    fontSize: { default: 22, [small]: 18 },
    lineHeight: 1.4,
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    color: santa.ink,
  },

  stub: {
    width: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
    paddingBlock: 8,
    maxWidth: '100%',
    borderTopWidth: 1,
    borderTopStyle: 'dashed',
    borderTopColor: santa.line,
  },
  code: {
    overflowWrap: 'anywhere',
    userSelect: 'all',
    fontFamily: cssVar.fontFamilyCode,
    fontSize: 14,
    minWidth: 0,
  },
  save: {
    backgroundColor: { 'default': santa.button, ':hover': santa.buttonHover },
    color: santa.fur,
  },
  hint: { fontSize: 12, color: cssVar.colorTextSecondary },
});

function Reward({ kind, label }: { kind: GiftKind; label: string }) {
  return (
    <span {...stylex.props(s.reward)} aria-label={label} data-reward={kind} role="img">
      <SantaArt height="100%" name={`prize-${kind}`} width="100%" />
    </span>
  );
}

export default function Gift({
  busy,
  gift,
  onOpen,
}: {
  busy: boolean;
  gift: OpenedGift | null;
  onOpen: () => void;
}) {
  const { t } = useTranslation('home');
  const [visible, setVisible] = useState(false);
  async function copy(text: string, success: string) {
    try {
      await navigator.clipboard.writeText(text);
      santaAudio.play('copy');
      toast.success(success);
      return true;
    } catch {
      santaAudio.play('error');
      toast.error(t('santa.manual'));
      return false;
    }
  }

  if (!gift)
    return (
      <div {...stylex.props(s.wrapper)}>
        <div {...stylex.props(s.box)}>
          <Flexbox align="center" gap={12}>
            <Text fontSize={16}>{t('santa.box')}</Text>
            <GiftRibbon busy={busy} onOpen={onOpen} />
            <Text fontSize={12} type="secondary">
              {busy ? t('santa.opening') : t('santa.unwrapHint')}
            </Text>
          </Flexbox>
        </div>
      </div>
    );

  const prize = t(`santa.${gift.kind}.value`);
  const name = t(`santa.${gift.kind}.name`);
  return (
    <div {...stylex.props(s.wrapper)}>
      <div {...stylex.props(s.card)} data-testid="santa-gift">
        <FestiveTrim variant="gift" />
        <div {...stylex.props(s.body)}>
          <SantaArt height={116} name="santa-given" width={116} />
          <h2 {...stylex.props(s.title)}>{t('santa.giftTitle')}</h2>
          <p {...stylex.props(s.quote)}>{gift.line?.trim() || t('santa.giftNote')}</p>
          <span {...stylex.props(s.signature)}>{t('santa.signature')}</span>
          <div {...stylex.props(s.prize)}>
            <Reward kind={gift.kind} label={name} />
            <Flexbox gap={2}>
              <span {...stylex.props(s.prizeName)}>{name}</span>
              <span {...stylex.props(s.value)} role="status">
                {prize}
              </span>
            </Flexbox>
          </div>
          <div {...stylex.props(s.stub)}>
            <code {...stylex.props(s.code)}>{visible ? gift.code : '••••••••••••'}</code>
            <Button size="small" type="text" onClick={() => setVisible(!visible)}>
              {visible ? t('santa.hide') : t('santa.show')}
            </Button>
          </div>
          <Flexbox horizontal gap={8} justify="center" wrap="wrap">
            <Button onClick={() => copy(gift.code, t('santa.copied'))}>{t('santa.copy')}</Button>
            <Button
              {...stylex.props(s.save)}
              href="https://api.smai.ai/console/topup"
              icon={ArrowUpRight}
              rel="noopener noreferrer"
              target="_blank"
              variant="primary"
            >
              {t('santa.redeem')}
            </Button>
          </Flexbox>
          <span {...stylex.props(s.hint)}>{t('santa.hint')}</span>
        </div>
      </div>
    </div>
  );
}
