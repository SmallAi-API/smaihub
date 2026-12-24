import { ActionIcon, type ModalInstance } from '@lobehub/ui';
import { ChatHeader } from '@lobehub/ui/chat';
import * as stylex from '@stylexjs/stylex';
import { DownloadIcon, Volume2, VolumeX } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import BackButton from '@/features/NavPanel/components/BackButton';

import { type ChatLine, openChatExport } from './ExportChat';
import { SantaAvatar } from './illustrations';
import { santaAudio } from './sound/engine';
import { useSantaMuted } from './sound/useSantaSound';
import { styles } from './styles';

export default memo(function VisitHeader({
  turns,
  busy,
}: {
  busy?: boolean;
  turns?: readonly { guest: string; santa: string; leak?: string | null }[];
}) {
  const { t } = useTranslation('home');
  const modal = useRef<ModalInstance | null>(null);
  useEffect(
    () => () => {
      modal.current?.close();
    },
    [],
  );
  const showExport = () => {
    if (busy || !turns?.length || modal.current) return;
    const lines: ChatLine[] = [];
    for (const turn of turns) {
      lines.push(
        { speaker: 'guest', text: turn.guest || t('santa.past') },
        { speaker: 'santa', text: turn.santa },
      );
      if (turn.leak)
        lines.push({ speaker: 'aside', text: t('santa.whisper', { leak: turn.leak }) });
    }
    modal.current = openChatExport(lines, t('santa.exportChat'), () => {
      modal.current = null;
    });
  };
  const muted = useSantaMuted();
  const soundLabel = t(muted ? 'santa.soundOn' : 'santa.soundOff');
  return (
    <ChatHeader
      {...stylex.props(styles.header)}
      gap={4}
      gaps={{ left: 8 }}
      left={
        <>
          <BackButton aria-label={t('santa.back')} title={t('santa.back')} to="/" />
          <SantaAvatar size={36} />
          <ChatHeader.Title title={t('santa.title')} />
        </>
      }
      right={
        <div {...stylex.props(styles.model)}>
          <ActionIcon
            aria-label={soundLabel}
            aria-pressed={!muted}
            icon={muted ? VolumeX : Volume2}
            title={soundLabel}
            onClick={() => {
              santaAudio.setMuted(!muted);
              if (muted) santaAudio.play('tap');
            }}
          />
          {!!turns?.length && (
            <ActionIcon
              aria-label={t('santa.exportChat')}
              disabled={busy}
              icon={DownloadIcon}
              title={t('santa.exportChat')}
              onClick={showExport}
            />
          )}
        </div>
      }
    />
  );
});
