import { ConfigProvider } from '@lobehub/ui';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { motion } from 'motion/react';
import { afterEach, expect, it, vi } from 'vitest';

import { getNavPanelRegistrySnapshot } from '@/features/NavPanel/registry';

import SantaPage, { SantaConversation } from './Conversation';
import GiftRibbon from './GiftRibbon';
import SantaEntry from './index';
import { santaAudio } from './sound/engine';
import WelcomeScene, { Moves } from './WelcomeScene';

// The app-wide button stub always renders a button, even for an external href.
vi.unmock('@lobehub/ui');

const state = vi.hoisted(() => ({
  createdAt: Date.parse('2026-12-24T15:59:59.999Z') as number | undefined,
  profileId: 'one',
  mobile: false,
  navigate: vi.fn(),
  mode: undefined as string | undefined,
  read: vi.fn(),
  exportChat: vi.fn(),
  close: vi.fn(),
  reset: vi.fn(),
  stream: vi.fn(),
  open: vi.fn(),
}));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => state.mobile }));
vi.mock('./ExportChat', () => ({
  openChatExport: (...args: unknown[]) => {
    state.exportChat(...args);
    return { close: state.close };
  },
}));
vi.mock('@/hooks/useCanEditCodexMessage', () => ({ useCanEditCodexMessage: () => false }));
vi.mock('@/features/EditorModal', () => ({ openEditorModal: vi.fn() }));
vi.mock('@/store/global', () => ({ useGlobalStore: () => false }));
vi.mock('@/store/global/selectors', () => ({ systemStatusSelectors: { wideScreen: () => false } }));
vi.mock('@/features/Workspace/useWorkspaceAwareNavigate', () => ({
  useWorkspaceAwareNavigate: () => state.navigate,
}));
vi.mock('@/store/serverConfig', () => ({
  useServerConfigStore: (selector: (store: unknown) => unknown) =>
    selector({ serverConfig: { santaMode: state.mode }, serverConfigInit: true }),
}));
vi.mock('@/store/user', () => ({
  useUserStore: (selector: (store: unknown) => unknown) =>
    selector({
      isSignedIn: true,
      user: { id: 'one' },
      userState: { createdAt: state.createdAt, userId: state.profileId },
    }),
}));
vi.mock('@/store/user/selectors', () => ({
  userGeneralSettingsSelectors: {
    config: () => ({ fontSize: 18, transitionMode: 'none' }),
    interfaceDensity: () => 'loose',
    fontSize: () => 18,
  },
  userProfileSelectors: { userId: () => 'one' },
}));
vi.mock('@/business/client/hooks/useActiveWorkspaceSlug', () => ({
  useActiveWorkspaceSlug: () => 'lobe-team',
}));
vi.mock('@/features/Electron/navigation/appNavigate', () => ({ appNavigate: state.navigate }));
vi.mock('@/libs/trpc/client', () => ({
  lambdaClient: {
    santa: {
      read: { mutate: state.read },
      reset: { mutate: state.reset },
      stream: { mutate: state.stream },
      open: { mutate: state.open },
    },
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));
afterEach(() => {
  cleanup();
  state.createdAt = Date.parse('2026-12-24T15:59:59.999Z');
  state.profileId = 'one';
  state.mode = undefined;
  state.mobile = false;
  santaAudio.setMuted(false);
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// The hidden live region repeats the settled reply for screen readers.
const visible = { ignore: 'script, style, [aria-live]' };
const variantOf = (node: Element) =>
  node
    .closest('[data-testid="santa-reply"]')
    ?.querySelector('[data-variant]')
    ?.getAttribute('data-variant');

const wrap = (node: React.ReactNode) =>
  render(
    <ConfigProvider enableCustomFonts={false} motion={motion}>
      {node}
    </ConfigProvider>,
  );

function withClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const old = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  return {
    writeText,
    restore: () => {
      if (old) Object.defineProperty(navigator, 'clipboard', old);
      else Reflect.deleteProperty(navigator, 'clipboard');
    },
  };
}

it('opens on Santa hiding the gift, with opening moves that only fill the draft', () => {
  const onOpen = vi.fn();
  const onChoose = vi.fn();
  const { container } = wrap(
    <>
      <WelcomeScene />
      <Moves onChoose={onChoose} />
      <GiftRibbon busy={false} onOpen={onOpen} />
    </>,
  );
  expect(screen.getByRole('heading', { name: 'santa.headline' })).toBeTruthy();
  expect(container.querySelector('[data-grip-pose="peek"]')).toBeTruthy();
  fireEvent.click(screen.getByText('santa.cookieLabel'));
  expect(onChoose).toHaveBeenCalledWith('santa.cookie');
  // Six distinct illustrations, each with its own opener.
  const moves = screen.getByTestId('santa-moves').querySelectorAll('button');
  expect(moves).toHaveLength(6);
  expect(new Set(Array.from(moves, (move) => move.querySelector('img')?.src)).size).toBe(6);
  expect(screen.getByText('santa.elfHint')).toBeTruthy();
  expect(screen.queryByText('santa.style.sincere')).toBeNull();
  fireEvent.click(screen.getByText('santa.elfLabel'));
  expect(onChoose).toHaveBeenLastCalledWith('santa.elf');
  fireEvent.click(screen.getByText('santa.heartLabel'));
  expect(onChoose).toHaveBeenLastCalledWith('santa.heart');
  fireEvent.click(screen.getByTestId('santa-ribbon'), { detail: 0 });
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(state.stream).not.toHaveBeenCalled();
});

it('keeps home empty and does not load any conversation when disabled', () => {
  const { container } = render(<SantaEntry />);
  expect(container.childElementCount).toBe(0);
  expect(state.read).not.toHaveBeenCalled();
});

it.each(['live', 'archive'])(
  'hides the %s home entry until the current account qualifies',
  (mode) => {
    state.mode = mode;
    state.profileId = 'previous';
    const { container, rerender } = render(<SantaEntry />);
    expect(container.childElementCount).toBe(0);
    state.profileId = 'one';
    state.createdAt = undefined;
    rerender(<SantaEntry />);
    expect(container.childElementCount).toBe(0);
    state.createdAt = Date.parse('2026-12-24T16:00:00Z');
    rerender(<SantaEntry />);
    expect(container.childElementCount).toBe(0);
    expect(state.read).not.toHaveBeenCalled();
  },
);

it('enters a dedicated chat route without opening a dialog or sending a message', () => {
  state.mode = 'live';
  wrap(<SantaEntry />);
  fireEvent.click(screen.getByText('santa.entry'));
  expect(state.navigate).toHaveBeenCalledWith('/agent/santa-2026');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(state.stream).not.toHaveBeenCalled();
});

it('lets Santa give in early, then reveals the gift note only after the gift opens', async () => {
  const first = { guest: 'msg0', santa: 'not so fast', grip: 70, mood: 'suspicious' };
  const done = {
    complete: true,
    result: { concession: 'fine, you win', style: 'humor', turn: 2 },
    turns: [
      first,
      { guest: 'msg1', santa: 'take it!', grip: 0, mood: 'defeated', variant: 'card' },
    ],
  };
  state.read.mockResolvedValue({ turns: [] });
  state.stream.mockImplementation(async function* ({ turn }: { turn: number }) {
    yield { text: 'partial', finished: false, mood: 'amused' };
    yield { state: turn === 1 ? done : { complete: false, turns: [first] } };
  });
  state.open.mockResolvedValue({ ...done, gift: { code: 'FAKE-PRESENT', kind: 'discount' } });
  const clipboard = withClipboard();
  try {
    const { container } = wrap(<SantaConversation owner="one" />);
    await screen.findByRole('textbox');
    for (let turn = 0; turn < 2; turn++) {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'msg' + turn } });
      fireEvent.click(screen.getByRole('button', { name: 'santa.send' }));
      if (!turn) {
        await screen.findByText(first.santa, visible);
        expect(screen.queryByText('santa.turnsLeft')).toBeNull();
      }
    }
    expect(state.stream.mock.calls.map(([input]) => input)).toEqual([
      { message: 'msg0', turn: 0 },
      { message: 'msg1', turn: 1 },
    ]);
    expect(await screen.findByText('take it!', visible)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('santa.box')).toBeTruthy();
    expect(container.querySelector('[data-grip-pose]')?.getAttribute('data-grip-pose')).toBe(
      'given',
    );
    expect(variantOf(screen.getByText('take it!', visible))).toBe('card');
    expect(screen.queryByTestId('santa-gift')).toBeNull();
    expect(container.querySelector('[data-reward]')).toBeNull();

    fireEvent.click(screen.getByTestId('santa-ribbon'), { detail: 0 });
    expect(await screen.findByText('santa.discount.value')).toBeTruthy();
    expect(container.querySelector('[data-reward]')?.getAttribute('data-reward')).toBe('discount');
    expect(screen.getByRole('heading', { name: 'santa.giftTitle' })).toBeTruthy();
    expect(screen.getByText('santa.giftNote')).toBeTruthy();
    expect(
      screen.queryByText(/fine, you win|santa\.(report|style\.|turnWon|saveReport|shareCopy)/),
    ).toBeNull();
    const redeem = screen.getByRole('link', { name: 'santa.redeem' });
    expect(redeem.getAttribute('href')).toBe('https://api.smai.ai/console/topup');
    expect(redeem.getAttribute('target')).toBe('_blank');
    expect(redeem.getAttribute('rel')).toContain('noreferrer');
    expect(screen.queryByText('FAKE-PRESENT')).toBeNull();
    fireEvent.click(screen.getByText('santa.copy'));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith('FAKE-PRESENT'));
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('santa.show'));
    expect(screen.getByText('FAKE-PRESENT')).toBeTruthy();
    fireEvent.click(screen.getByText('santa.hide'));
    expect(screen.queryByText('FAKE-PRESENT')).toBeNull();
    expect(state.stream).toHaveBeenCalledTimes(2);
    expect(state.open).toHaveBeenCalledTimes(1);
  } finally {
    clipboard.restore();
  }
});

it('keeps accepting messages without a countdown until the server ends the chat', async () => {
  const turns = Array.from({ length: 9 }, (_, i) => ({ guest: 'g' + i, santa: 's' + i, grip: 60 }));
  state.read.mockResolvedValue({ turns });
  wrap(<SantaConversation owner="one" />);
  await screen.findByText('s8', visible);
  expect(screen.queryByText('santa.turnsLeft')).toBeNull();
  expect(screen.getByRole('textbox')).toBeTruthy();
});

it('keeps the preview and edited draft when a live reply breaks', async () => {
  state.read.mockResolvedValue({ turns: [] });
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  state.stream.mockImplementation(async function* () {
    yield { text: '先给你留一个位置', finished: false, mood: 'bargaining', variant: 'note' };
    await gate;
    throw new Error('interrupted');
  });
  const view = wrap(<SantaConversation owner="one" />);
  const input = await screen.findByRole('textbox');
  fireEvent.change(input, { target: { value: '你不和我聊天？' } });
  fireEvent.click(screen.getByText('santa.cookieLabel'));
  expect((input as HTMLTextAreaElement).value).toBe('你不和我聊天？');
  fireEvent.click(screen.getByText('santa.keepDraft'));
  expect(document.activeElement).toBe(input);
  expect(state.stream).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'santa.send' }));
  const partial = await screen.findByText('先给你留一个位置');
  expect(variantOf(partial)).toBe('note');
  expect(screen.getByTestId('santa-stream').querySelector('[data-mood="bargaining"]')).toBeTruthy();
  resume();
  await screen.findByRole('alert');
  const restored = screen.getByRole('textbox') as HTMLTextAreaElement;
  expect(restored.value).toBe('你不和我聊天？');
  fireEvent.click(screen.getByText('santa.heartLabel'));
  fireEvent.click(screen.getByText('santa.replaceDraft'));
  expect(restored.value).toBe('santa.heart');
  fireEvent.click(screen.getByText('santa.elfLabel'));
  expect(restored.value).toBe('santa.elf');
  expect(state.stream).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('santa-ribbon')).toBeNull();
  view.unmount();
  expect(getNavPanelRegistrySnapshot().has('agent')).toBe(false);
});

it('keeps the gift on cancel and returns to the welcome after a confirmed preview reset', async () => {
  state.read.mockResolvedValue({
    complete: true,
    gift: { code: 'TEST-DEMO', kind: 'plus', line: 'a week of Plus' },
    result: { concession: 'ok ok', style: 'sincere', turn: 1 },
    resetVersion: '42',
    turns: [{ guest: 'hi', santa: 'my saved reply', grip: 0 }],
  });
  state.reset.mockResolvedValue({ turns: [] });
  wrap(<SantaConversation owner="one" />);
  await screen.findByText('my saved reply', visible);
  expect(screen.getByText('a week of Plus')).toBeTruthy();
  fireEvent.click(screen.getByText('santa.reset'));
  fireEvent.click(screen.getByText('santa.resetCancel'));
  expect(state.reset).not.toHaveBeenCalled();
  expect(screen.getByText('my saved reply', visible)).toBeTruthy();
  fireEvent.click(screen.getByText('santa.reset'));
  fireEvent.click(screen.getByText('santa.resetConfirm'));
  expect(await screen.findByText('santa.headline')).toBeTruthy();
  expect(screen.queryByText('my saved reply', visible)).toBeNull();
  expect(screen.queryByText('santa.plus.value')).toBeNull();
  expect(state.reset).toHaveBeenCalledWith({ version: '42' });
});

it('restores a saved chat with Markdown bubbles, a legacy fallback and a direct return home', async () => {
  state.mode = 'live';
  state.read.mockResolvedValue({
    turns: [
      {
        guest: '我写了 **一个项目**',
        santa: '这次你写了 **什么**？',
        variant: 'tag',
        leak: '曲奇',
      },
      { guest: '', santa: 'old letter edition', postscript: 'p.s.' },
    ],
  });
  wrap(<SantaPage />);
  await screen.findByRole('textbox');
  const guests = screen.getAllByTestId('santa-guest');
  const replies = screen.getAllByTestId('santa-reply');
  expect(guests).toHaveLength(2);
  expect(guests[0].querySelector('strong')?.textContent).toBe('一个项目');
  expect(guests[1].textContent).toContain('santa.past');
  expect(replies[0].textContent).toContain('santa.title');
  expect(replies[0].querySelector('strong')?.textContent).toBe('什么');
  expect(replies[0].querySelector('[data-variant]')?.getAttribute('data-variant')).toBe('tag');
  expect(replies[0].textContent).toContain('santa.whisper');
  expect(replies[1].querySelector('[data-variant]')?.getAttribute('data-variant')).toBe('snowcap');
  for (const reply of replies)
    expect(reply.querySelector('[data-santa-art="santa-avatar"]')).toBeTruthy();
  expect(getNavPanelRegistrySnapshot().has('agent')).toBe(false);
  fireEvent.click(screen.getByLabelText('santa.back'));
  expect(state.navigate).toHaveBeenCalledWith('/lobe-team/', { escape: true });
  expect(state.stream).not.toHaveBeenCalled();
});

it('keeps the welcome header quiet until a message has been answered', async () => {
  state.mode = 'live';
  state.read.mockResolvedValue({ turns: [] });
  wrap(<SantaPage />);
  await screen.findByRole('textbox');
  expect(screen.queryByLabelText('santa.rules')).toBeNull();
  expect(screen.queryByText('santa.scene')).toBeNull();
  expect(screen.queryByLabelText('santa.exportChat')).toBeNull();
  expect(screen.queryByText(/santa\.(quota|plus|discount)\.(name|value)/)).toBeNull();
  expect(state.open).not.toHaveBeenCalled();
});

it('keeps the bottom composer and sound preference across the first reply', async () => {
  state.mode = 'live';
  state.read.mockResolvedValue({ turns: [] });
  state.stream.mockImplementation(async function* () {
    yield { state: { turns: [{ guest: 'hello', santa: 'welcome back', grip: 90 }] } };
  });
  wrap(<SantaPage />);
  const input = await screen.findByRole('textbox');
  expect(input.closest('footer')).toBeTruthy();
  expect(input.getAttribute('placeholder')).toBe('santa.firstDraft');
  expect(screen.queryByText('santa.tip')).toBeNull();
  expect(input).toBeInstanceOf(HTMLTextAreaElement);
  fireEvent.change(input, { target: { value: 'hello' } });
  expect(screen.queryByLabelText('santa.pause')).toBeNull();
  fireEvent.click(screen.getByLabelText('santa.soundOff'));
  expect(santaAudio.isMuted()).toBe(true);
  expect(screen.getByLabelText('santa.soundOn')).toBeTruthy();
  expect((input as HTMLTextAreaElement).value).toBe('hello');
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  expect(state.stream).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  await screen.findByText('welcome back', visible);
  expect(screen.getByRole('textbox')).toBe(input);
  expect(input.getAttribute('placeholder')).toBe('santa.placeholder');
  expect(screen.queryByLabelText('santa.resume')).toBeNull();
  expect(screen.getByLabelText('santa.exportChat')).toBeTruthy();
  expect(screen.getByLabelText('santa.soundOn')).toBeTruthy();
  expect(state.read).toHaveBeenCalledTimes(1);
  expect(state.stream).toHaveBeenCalledTimes(1);
});

it('keeps mobile drafts editable in one line and waits for the IME before sending', async () => {
  state.mobile = true;
  state.read.mockResolvedValue({ turns: [] });
  state.stream.mockImplementation(async function* () {
    yield { state: { turns: [{ guest: '你好', santa: 'hello', grip: 70 }] } };
  });
  wrap(<SantaConversation owner="one" />);
  const input = await screen.findByRole('textbox');
  expect(input).toBeInstanceOf(HTMLInputElement);
  fireEvent.click(screen.getByText('santa.heartLabel'));
  expect(document.activeElement).toBe(input);
  expect((input as HTMLInputElement).value).toBe('santa.heart');
  fireEvent.change(input, { target: { value: '你好' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  expect(state.stream).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  await screen.findByText('hello', visible);
  expect(state.stream).toHaveBeenCalledExactlyOnceWith({ message: '你好', turn: 0 });
  expect(screen.getByRole('textbox')).toBe(input);
});

it('exports only settled dialogue even after showing a private code and closes it on exit', async () => {
  state.mode = 'archive';
  state.read.mockResolvedValue({
    archived: true,
    complete: true,
    gift: { code: 'TEST-DO-NOT-EXPORT', kind: 'quota', line: 'personal gift note' },
    result: { concession: 'you got me', style: 'tech', turn: 2 },
    turns: [
      { guest: '', santa: 'nice', leak: 'cookie' },
      {
        guest: 'my reply',
        santa: 'here it is',
        giftLine: 'personal gift note',
        concession: 'you got me',
        grip: 0,
      },
    ],
  });
  const view = wrap(<SantaPage />);
  fireEvent.click(await screen.findByText('santa.show'));
  expect(screen.getByText('TEST-DO-NOT-EXPORT')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('santa.exportChat'));
  await waitFor(() => expect(state.exportChat).toHaveBeenCalledOnce());
  expect(state.exportChat.mock.calls[0][0]).toEqual([
    { speaker: 'guest', text: 'santa.past' },
    { speaker: 'santa', text: 'nice' },
    { speaker: 'aside', text: 'santa.whisper' },
    { speaker: 'guest', text: 'my reply' },
    { speaker: 'santa', text: 'here it is' },
  ]);
  expect(JSON.stringify(state.exportChat.mock.calls)).not.toMatch(
    /DO-NOT-EXPORT|personal gift note|you got me/,
  );
  expect(state.open).not.toHaveBeenCalled();
  view.unmount();
  expect(state.close).toHaveBeenCalledOnce();
});

it('keeps an unsent draft and an interrupted stream out of the saved chat', async () => {
  state.mode = 'live';
  state.read.mockResolvedValue({ turns: [{ guest: 'first', santa: 'cookie' }] });
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  state.stream.mockImplementation(async function* () {
    yield { text: 'partial reply' };
    await gate;
    throw new Error('interrupted');
  });
  wrap(<SantaPage />);
  const box = await screen.findByRole('textbox');
  fireEvent.change(box, { target: { value: 'unsent draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'santa.send' }));
  await screen.findByText('partial reply');
  fireEvent.click(screen.getByLabelText('santa.exportChat'));
  expect(state.exportChat).not.toHaveBeenCalled();
  resume();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByLabelText('santa.exportChat'));
  await waitFor(() => expect(state.exportChat).toHaveBeenCalledOnce());
  expect(state.exportChat.mock.calls[0][0]).toEqual([
    { speaker: 'guest', text: 'first' },
    { speaker: 'santa', text: 'cookie' },
  ]);
});

it.each(['quota', 'plus', 'discount'])(
  'draws the %s reward only after opening succeeds',
  async (kind) => {
    const done = {
      complete: true,
      result: { concession: 'sure', style: 'mixed', turn: 3 },
      turns: [{ guest: 'move', santa: 'here', grip: 0 }],
    };
    state.read.mockResolvedValue(done);
    state.open
      .mockRejectedValueOnce(new Error('interrupted'))
      .mockResolvedValueOnce({ ...done, gift: { kind, code: 'TEST-SECRET' } });
    const { container } = wrap(<SantaConversation owner="one" />);
    fireEvent.click(await screen.findByTestId('santa-ribbon'), { detail: 0 });
    await screen.findByText('santa.retryGift');
    expect(container.querySelector('[data-reward]')).toBeNull();
    fireEvent.click(screen.getByTestId('santa-ribbon'), { detail: 0 });
    await screen.findByText('santa.' + kind + '.value');
    expect(container.querySelector('[data-reward]')?.getAttribute('data-reward')).toBe(kind);
    expect(screen.queryByText('TEST-SECRET')).toBeNull();
    expect(state.stream).not.toHaveBeenCalled();
  },
);
