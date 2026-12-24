import { ChatInput, ChatInputActionBar } from '@lobehub/editor/react';
import { Button, Flexbox, Icon, Input, Text, TextArea } from '@lobehub/ui';
import { cssVar } from '@lobehub/ui/stylex/cssVar.stylex';
import * as stylex from '@stylexjs/stylex';
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import {
  type ChangeEvent,
  Fragment,
  type KeyboardEvent,
  memo,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import BubblesLoading from '@/components/BubblesLoading';
import ConversationSegmentSkeleton from '@/components/Skeleton/Conversation/Segment';
import MarkdownMessage from '@/features/Conversation/Markdown';
import { createStore, Provider } from '@/features/Conversation/store';
import WideScreenContainer from '@/features/WideScreenContainer';
import { useIsMobile } from '@/hooks/useIsMobile';
import { lambdaClient } from '@/libs/trpc/client';
import { useServerConfigStore } from '@/store/serverConfig';
import { useUserStore } from '@/store/user';
import { userGeneralSettingsSelectors, userProfileSelectors } from '@/store/user/selectors';

import { SantaBubble } from './Bubble/SantaBubble';
import { FestiveTrim } from './FestiveTrim';
import Gift, { type GiftKind } from './Gift';
import { type Mood } from './mood';
import { gripPose, loosened } from './Showdown/gripPose';
import { Stage } from './Showdown/Stage';
import { santaAudio } from './sound/engine';
import { useSoundUnlock } from './sound/useSantaSound';
import { styles } from './styles';
import { useSantaTheme } from './theme';
import { santa } from './tokens.stylex';
import { requireOpenedGift } from './unwrap';
import VisitHeader from './VisitHeader';
import WelcomeScene, { Moves } from './WelcomeScene';

const reduced = '@media (prefers-reduced-motion: reduce)';
const small = '@media (max-width: 600px)';
const rise = stylex.keyframes({
  from: { opacity: 0, transform: 'translateY(8px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});

const c = stylex.create({
  stage: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 8,
    paddingTop: 4,
    paddingBottom: 6,
    backgroundImage: `linear-gradient(${cssVar.colorBgContainer} 72%, transparent)`,
  },
  settled: { position: 'relative', backgroundImage: 'none' },
  hold: { width: { default: 160, [small]: 120 }, flexShrink: 0 },
  guestRow: { display: 'flex', justifyContent: 'flex-end', marginBlock: 8, paddingInline: 12 },
  guest: {
    position: 'relative',
    maxWidth: 'min(78%, 560px)',
    paddingInline: 16,
    paddingBlock: 12,
    borderRadius: 16,
    borderEndEndRadius: 4,
    backgroundColor: santa.guest,
    overflowWrap: 'anywhere',
    color: santa.ink,
    animationName: { default: rise, [reduced]: 'none' },
    animationDuration: '260ms',
    animationTimingFunction: 'cubic-bezier(.2,.7,.2,1)',
  },
  composerField: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    height: 44,
    padding: 0,
    containerType: 'inline-size',
  },
  draft: {
    '::placeholder': {
      color: cssVar.colorTextSecondary,
      fontSize: 'clamp(12px, 5.6cqi, 16px)',
    },
  },
  // Highlight the send action only when a draft is ready.
  nose: {
    width: { default: 40, [small]: 44 },
    minWidth: { default: 40, [small]: 44 },
    height: { default: 40, [small]: 44 },
    paddingInline: 0,
    borderRadius: '50%',
    borderWidth: 1.5,
    borderStyle: 'solid',
    borderColor: { 'default': santa.button, ':disabled': santa.line },
    color: { 'default': santa.fur, ':disabled': cssVar.colorTextSecondary },
    backgroundColor: {
      'default': santa.button,
      ':hover': santa.buttonHover,
      ':disabled': cssVar.colorFillSecondary,
    },
    cursor: { 'default': 'pointer', ':disabled': 'not-allowed' },
    transform: { 'default': 'scale(1)', ':active': 'scale(.92)' },
    transitionProperty: { default: 'transform, background-color, color', [reduced]: 'none' },
    transitionDuration: '160ms',
  },
  waiting: { display: 'flex', alignItems: 'center', gap: 8 },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});

export default function SantaPage() {
  const { t } = useTranslation('home');
  const mode = useServerConfigStore((s) => s.serverConfig.santaMode);
  const loaded = useServerConfigStore((s) => s.serverConfigInit);
  const owner = useUserStore((s) => (s.isSignedIn ? userProfileSelectors.userId(s) : undefined));
  const theme = useSantaTheme();
  const soundRoot = useSoundUnlock(loaded && !!owner && !!mode);
  return (
    <section
      {...(theme ? stylex.props(styles.page, theme) : stylex.props(styles.page))}
      data-testid="santa-page"
      ref={soundRoot}
    >
      {(!loaded || !owner || !mode) && <VisitHeader />}
      {!loaded ? (
        <ConversationSegmentSkeleton />
      ) : !owner || !mode ? (
        <Flexbox align="center" padding={32}>
          {owner ? t('santa.closed') : t('santa.login')}
        </Flexbox>
      ) : (
        <SantaConversation key={owner} owner={owner} />
      )}
    </section>
  );
}

// Markdown rendering needs a conversation context. Static mode keeps the
// campaign out of ordinary topic fetching, drafts and message persistence.
const createSantaStore = () =>
  createStore({
    context: { agentId: 'santa-2026', topicId: null, threadId: null },
    messages: [],
  });

// Keep settled rows stable while the draft or streamed reply changes.
const Guest = memo(({ text }: { text: string }) => (
  <div {...stylex.props(c.guestRow)} data-testid="santa-guest">
    <div {...stylex.props(c.guest)}>
      <MarkdownMessage enableStream={false}>{text}</MarkdownMessage>
    </div>
  </div>
));

const moodSound: Partial<Record<string, 'defeat' | 'giggle' | 'hmm' | 'oops'>> = {
  amused: 'giggle',
  defeated: 'defeat',
  softening: 'oops',
  suspicious: 'hmm',
};

const api = lambdaClient.santa;
type State = Awaited<ReturnType<typeof api.read.mutate>>;
interface Preview {
  finished?: boolean;
  mood?: string;
  text: string;
  variant?: string;
}

export function SantaConversation({ owner }: { owner: string }) {
  const { t } = useTranslation('home');
  const account = useUserStore(userProfileSelectors.userId);
  const fontSize = useUserStore(userGeneralSettingsSelectors.fontSize);
  const animate = useUserStore(
    (s) => userGeneralSettingsSelectors.config(s).transitionMode === 'fadeIn',
  );
  const [data, setData] = useState<State>();
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState('');
  const confirmDraft = useRef<HTMLDivElement>(null);
  const [replacement, setReplacement] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [away, setAway] = useState(false);
  const [opening, setOpening] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [pending, setPending] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();
  const editor = useRef<HTMLTextAreaElement>(null);
  const mobileEditor = useRef<HTMLInputElement>(null);
  const focusDraft = () => (mobileEditor.current ?? editor.current)?.focus();
  const lock = useRef(false);
  const follow = useRef(true);

  async function run(action: () => Promise<State>, clear = false, unwrap = false) {
    if (lock.current || owner !== account) return;
    lock.current = true;
    setOpening(unwrap);
    setConfirmReset(false);
    setBusy(true);
    setError('');
    try {
      const next = await action();
      setData(next);
      if (unwrap && next.gift) santaAudio.play('chime');
      if (clear) {
        setDraft('');
        setSelected('');
        setReplacement('');
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'REGISTRATION_CUTOFF') {
        setData((current) => current && { ...current, registrationRestricted: true });
        return;
      }
      santaAudio.play('error');
      setError(
        unwrap
          ? t('santa.retryGift')
          : code === 'EMPTY'
            ? t('santa.empty')
            : code === 'STALE'
              ? t('santa.changed')
              : code === 'BUSY'
                ? t('santa.busy')
                : code === 'LONG'
                  ? t('santa.long')
                  : code === 'LIMIT'
                    ? t('santa.limit')
                    : t('santa.error'),
      );
    } finally {
      lock.current = false;
      setOpening(false);
      setBusy(false);
    }
  }
  useEffect(() => {
    if (replacement) {
      confirmDraft.current?.focus({ preventScroll: true });
      confirmDraft.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [replacement]);

  const refresh = useEffectEvent(() => run(() => api.read.mutate()));
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [owner, account]);

  // Follow the newest line while the guest stays near the bottom, including
  // when bubbles, the gift card or fonts finish measuring after commit.
  const started = !!data?.turns.length || !!pending;
  const ready = !!data && (started || !!data.complete);
  useEffect(() => {
    const feed = log.current;
    const body = content.current;
    if (!feed || !body) return;
    const stick = () => {
      if (follow.current) feed.scrollTop = feed.scrollHeight;
    };
    stick();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(stick);
    observer.observe(body);
    observer.observe(feed);
    return () => observer.disconnect();
  }, [ready]);
  useEffect(() => {
    const feed = log.current;
    if (feed && follow.current) feed.scrollTop = feed.scrollHeight;
  }, [data, pending, preview]);

  if (account !== owner) return null;
  const turns = data?.turns ?? [];
  const count = turns.length;
  const last = turns.at(-1);
  const version = data?.resetVersion;
  const complete = !!data?.complete;
  const grip = complete ? 0 : (last?.grip ?? 100);
  const mood = ((pending ? preview?.mood : undefined) ?? last?.mood ?? 'smug') as Mood;

  // One cue per settled reply: the hand giving way wins over the face.
  const react = (next: State) => {
    const settled = next.turns.at(-1);
    if (!settled) return;
    if (next.complete) return santaAudio.play('hoho');
    if (loosened(gripPose(grip, mood), gripPose(settled.grip ?? grip, settled.mood as Mood)))
      return santaAudio.play('release');
    const cue = settled.mood ? moodSound[settled.mood] : undefined;
    if (cue) santaAudio.play(cue);
  };

  const send = async () => {
    const message = draft.trim();
    if (busy || lock.current || !message) return;
    santaAudio.play('send');
    follow.current = true;
    setAway(false);
    setReplacement('');
    setPending(message);
    await run(async () => {
      const stream = await api.stream.mutate({ message, turn: count });
      let saved: State | undefined;
      for await (const event of stream) {
        if ('error' in event) throw new Error(event.error);
        if ('state' in event) saved = event.state;
        else setPreview(event);
      }
      if (!saved) throw new Error('UNAVAILABLE');
      react(saved);
      return saved;
    }, true);
    setPreview(undefined);
    setPending('');
    requestAnimationFrame(focusDraft);
  };

  if (!data && !error)
    return (
      <>
        <VisitHeader />
        <ConversationSegmentSkeleton />
      </>
    );
  if (data?.registrationRestricted)
    return (
      <>
        <VisitHeader />
        <Flexbox align="center" padding={32} role="status">
          {t('santa.registrationCutoff')}
        </Flexbox>
      </>
    );
  const welcome = !!data && !data.archived && !complete && !started;
  const choose = (value: string) => {
    setSelected(value);
    setDraft(value);
    setReplacement('');
    focusDraft();
  };
  const talking = !!pending && !!preview?.text;
  const notice = error && (
    <Flexbox horizontal align="center" gap={8} justify="center" padding={8} wrap="wrap">
      <span role="alert">{error}</span>
      <Button disabled={busy} onClick={() => run(() => api.read.mutate())}>
        {t('santa.refresh')}
      </Button>
    </Flexbox>
  );
  const placeholder = t(welcome ? 'santa.firstDraft' : 'santa.placeholder');
  const field = {
    'aria-label': placeholder,
    'disabled': busy,
    'maxLength': 500,
    'onChange': (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(e.target.value);
      setSelected('');
      setReplacement('');
    },
    'onPressEnter': (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      void send();
    },
    'placeholder': busy ? t('santa.wait') : placeholder,
    'value': pending ? '' : draft,
    'variant': 'borderless' as const,
  };
  const sendButton = (
    <Button
      {...stylex.props(c.nose)}
      aria-label={t('santa.send')}
      disabled={busy || !draft.trim()}
      icon={<Icon icon={ArrowUp} />}
      title={busy ? t('santa.wait') : draft.trim() ? t('santa.send') : placeholder}
      onClick={() => send()}
    />
  );
  const composer = mobile ? (
    <ChatInput
      minHeight={52}
      resize={false}
      styles={{
        body: {
          alignItems: 'center',
          display: 'flex',
          gap: 4,
          paddingBlock: 4,
          paddingInline: '12px 4px',
        },
      }}
    >
      <Input
        {...field}
        {...stylex.props(c.composerField)}
        classNames={{ input: stylex.props(c.draft).className }}
        enterKeyHint="send"
        ref={mobileEditor}
        styles={{ input: { fontSize } }}
      />
      {sendButton}
    </ChatInput>
  ) : (
    <ChatInput
      maxHeight={320}
      minHeight={36}
      resize={false}
      footer={
        <ChatInputActionBar justify="flex-end" right={sendButton} style={{ paddingRight: 8 }} />
      }
      onBodyClick={focusDraft}
    >
      <TextArea
        {...field}
        autoSize={{ minRows: 1, maxRows: 5 }}
        ref={editor}
        style={{ fontSize, padding: 0 }}
      />
    </ChatInput>
  );
  return (
    <>
      <VisitHeader busy={busy} turns={data?.turns} />
      {welcome ? (
        <div {...stylex.props(styles.welcomeFeed)}>
          <FestiveTrim cue={selected} variant="welcome" />
          <div {...stylex.props(styles.welcome)}>
            <WelcomeScene selected={selected} />
            <Moves
              disabled={busy}
              selected={selected}
              onChoose={(value) => {
                if (draft.trim() && draft !== selected && draft !== value) setReplacement(value);
                else choose(value);
              }}
            />
            {replacement && (
              <Flexbox
                aria-label={t('santa.replaceQuestion')}
                gap={8}
                ref={confirmDraft}
                role="group"
                tabIndex={-1}
              >
                <span role="status">
                  {t('santa.replaceQuestion')} {replacement}
                </span>
                <Flexbox horizontal gap={8} wrap="wrap">
                  <Button
                    onClick={() => {
                      setReplacement('');
                      focusDraft();
                    }}
                  >
                    {t('santa.keepDraft')}
                  </Button>
                  <Button type="primary" onClick={() => choose(replacement)}>
                    {t('santa.replaceDraft')}
                  </Button>
                </Flexbox>
              </Flexbox>
            )}
            <Flexbox align="center">
              <Text fontSize={12} type="secondary">
                {t('santa.info')}
              </Text>
            </Flexbox>
          </div>
        </div>
      ) : (
        <div {...stylex.props(styles.viewport)}>
          <div
            ref={log}
            onScroll={(event) => {
              const feed = event.currentTarget;
              follow.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 96;
              setAway(!follow.current);
            }}
            {...stylex.props(styles.feed)}
          >
            <WideScreenContainer
              {...stylex.props(styles.messages)}
              wrapperStyle={{ flex: '1 0 auto' }}
            >
              <div ref={content}>
                <Provider createStore={createSantaStore}>
                  {started && (
                    <div {...stylex.props(c.stage, complete && c.settled)}>
                      {!complete && <FestiveTrim cue={count + Number(talking)} variant="chat" />}
                      <div {...stylex.props(c.hold)}>
                        <Stage grip={grip} mood={mood} talking={talking} />
                      </div>
                    </div>
                  )}
                  {turns.map((turn, i) => (
                    <Fragment key={i}>
                      <Guest text={turn.guest || t('santa.past')} />
                      <SantaBubble
                        leak={turn.leak}
                        mood={turn.mood as Mood | undefined}
                        text={turn.santa}
                        variant={complete && i === count - 1 ? 'card' : turn.variant}
                      />
                    </Fragment>
                  ))}
                  {complete && data && (
                    <Gift
                      busy={opening}
                      gift={data.gift ? { ...data.gift, kind: data.gift.kind as GiftKind } : null}

                      onOpen={() =>
                        run(() => requireOpenedGift(() => api.open.mutate()), false, true)
                      }
                    />
                  )}
                  {pending && (
                    <div data-testid="santa-stream">
                      <Guest text={pending} />
                      <SantaBubble
                        streaming
                        animated={animate}
                        mood={preview?.mood as Mood | undefined}
                        text={preview?.text ?? ''}
                        variant={preview?.finished ? 'card' : preview?.variant}
                      >
                        {preview?.text ? undefined : (
                          <span {...stylex.props(c.waiting)}>
                            <BubblesLoading />
                            <Text type="secondary">{t('santa.wait')}</Text>
                          </span>
                        )}
                      </SantaBubble>
                    </div>
                  )}
                </Provider>
                {data?.archived && !complete && <Text>{t('santa.ended')}</Text>}
              </div>
            </WideScreenContainer>
          </div>
          {/* Announce settled replies once instead of every streamed token. */}
          <span aria-live="polite" {...stylex.props(c.hidden)}>
            {pending ? '' : (last?.santa ?? '')}
          </span>
          {away && !complete && started && (
            <div {...stylex.props(styles.latest)}>
              <Button
                {...stylex.props(styles.jump)}
                onClick={() => {
                  const feed = log.current;
                  if (feed) {
                    follow.current = true;
                    feed.scrollTop = feed.scrollHeight;
                    setAway(false);
                  }
                }}
              >
                <Icon icon={ArrowDown} />
                {t('santa.latest')}
              </Button>
            </div>
          )}
        </div>
      )}
      {version && (
        <Flexbox align="center" gap={8} paddingBlock={8} paddingInline={16}>
          {confirmReset ? (
            <>
              <Text role="alert" type="secondary">
                {t('santa.resetHint')}
              </Text>
              <Flexbox horizontal gap={8}>
                <Button onClick={() => setConfirmReset(false)}>{t('santa.resetCancel')}</Button>
                <Button
                  danger
                  disabled={busy}
                  onClick={() => {
                    follow.current = true;
                    setAway(false);
                    void run(() => api.reset.mutate({ version }), true);
                  }}
                >
                  {t('santa.resetConfirm')}
                </Button>
              </Flexbox>
            </>
          ) : (
            <Button
              disabled={busy}
              icon={<Icon icon={RotateCcw} />}
              type="text"
              onClick={() => setConfirmReset(true)}
            >
              {t('santa.reset')}
            </Button>
          )}
        </Flexbox>
      )}
      {notice}
      {data && !data.archived && !complete && (
        <footer {...stylex.props(styles.footer)}>
          <WideScreenContainer>{composer}</WideScreenContainer>
        </footer>
      )}
    </>
  );
}
