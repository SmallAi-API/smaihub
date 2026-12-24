import { ActionIcon, Button, createModal, Flexbox, Spin } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';
import { ChevronLeft, ChevronRight, DownloadIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ExportLayout from '@/features/ShareModal/components/ExportLayout';

import { type ChatLine, type prepareChat } from './chatImage';

export type { ChatLine } from './chatImage';

const s = stylex.create({
  preview: {
    width: '100%',
    maxWidth: 540,
    display: 'block',
    marginInline: 'auto',
    marginBottom: 16,
    borderRadius: 8,
  },
});

type DocumentImage = Awaited<ReturnType<typeof prepareChat>>;

function ChatPreview({ lines }: { lines: ChatLine[] }) {
  const { t } = useTranslation('home');
  const [index, setIndex] = useState(0);
  const [retry, setRetry] = useState(0);
  const [image, setImage] = useState<DocumentImage>();
  const [error, setError] = useState(false);
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    import('./chatImage')
      .then(({ prepareChat }) =>
        prepareChat(lines, {
          title: t('santa.chatTitle'),
          guest: t('santa.me'),
          santa: t('santa.title'),
        }),
      )
      .then((value) => {
        if (active) setImage(value);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [lines, t, retry]);

  useEffect(() => {
    if (!image) return;
    let active = true;
    let src: string | undefined;
    image
      .render(index)
      .then((blob) => {
        if (!active) return;
        src = URL.createObjectURL(blob);
        setUrl(src);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [image, index]);

  const count = image?.count ?? 0;
  const step = (n: number) => {
    setUrl('');
    setIndex(n);
  };
  return (
    <ExportLayout
      meta={t('santa.exportNote')}
      actions={
        <Button
          disabled={!url}
          download={`smai.ai-Santa-chat${count > 1 ? '-' + (index + 1) : ''}.png`}
          href={url || undefined}
          icon={DownloadIcon}
          loading={!url && !error}
          variant="primary"
        >
          {t('santa.download')}
        </Button>
      }
      toolbar={
        count > 1 && (
          <Flexbox horizontal align="center" gap={8} justify="center" width="100%">
            <ActionIcon
              aria-label={t('santa.previous')}
              disabled={!url || index === 0}
              icon={ChevronLeft}
              title={t('santa.previous')}
              onClick={() => step(index - 1)}
            />
            <span aria-live="polite">
              {index + 1} / {count}
            </span>
            <ActionIcon
              aria-label={t('santa.next')}
              disabled={!url || index + 1 >= count}
              icon={ChevronRight}
              title={t('santa.next')}
              onClick={() => step(index + 1)}
            />
          </Flexbox>
        )
      }
    >
      {error ? (
        <Flexbox align="center" gap={12} padding={16}>
          <span role="alert">{t('santa.saveFailed')}</span>
          <Button
            onClick={() => {
              setError(false);
              setImage(undefined);
              setRetry((n) => n + 1);
            }}
          >
            {t('santa.retry')}
          </Button>
        </Flexbox>
      ) : url ? (
        <img
          {...stylex.props(s.preview)}
          alt={t('santa.chatTitle')}
          data-testid="santa-chat-preview"
          src={url}
        />
      ) : (
        <Flexbox align="center" padding={32}>
          <Spin />
        </Flexbox>
      )}
    </ExportLayout>
  );
}

export function openChatExport(lines: ChatLine[], title: string, afterClose: () => void) {
  return createModal({
    content: <ChatPreview lines={lines} />,
    footer: null,
    maskClosable: true,
    onOpenChangeComplete: (open) => {
      if (!open) afterClose();
    },
    styles: {
      content: {
        display: 'flex',
        flexDirection: 'column',
        height: 'min(78dvh, 790px)',
        padding: 0,
      },
    },
    title,
    width: 'min(94vw, 624px)',
  });
}
