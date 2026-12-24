import { afterEach, describe, expect, it, vi } from 'vitest';

import { santaAudio } from './engine';
import { attachMusic } from './music';

class Player {
  loop = false;
  paused = true;
  src = '';
  currentTime = 0;
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  removeAttribute = vi.fn();
  load = vi.fn();
}

const mount = (activated = false) => {
  const player = new Player();
  const makePlayer = vi.fn(function () {
    return player;
  });
  vi.stubGlobal('Audio', makePlayer);
  const page = document.createElement('section');
  document.body.append(page);
  const detach = attachMusic(page, activated);
  const tap = () => page.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const hidden = (next: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: next });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  return { detach, hidden, makePlayer, page, player, tap };
};

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'hidden');
  document.body.replaceChildren();
  santaAudio.setMuted(false);
});

describe('Santa background music', () => {
  it('starts on a visit gesture and keeps one continuous track across later actions', () => {
    const { detach, makePlayer, page, player, tap } = mount();
    document.body.click();
    expect(makePlayer).not.toHaveBeenCalled();
    page.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(player.loop).toBe(true);
    expect(player.src).toMatch(/christmas-piano.*\.mp3/);
    player.currentTime = 27;
    tap();
    tap();
    expect(player.play).toHaveBeenCalledOnce();
    expect(player.currentTime).toBe(27);
    detach();
    expect(player.paused).toBe(true);
    expect(player.removeAttribute).toHaveBeenCalledWith('src');
    expect(player.load).toHaveBeenCalledOnce();
    tap();
    expect(player.play).toHaveBeenCalledOnce();
  });

  it('does not fetch while muted and resumes from the same point only when visible', () => {
    santaAudio.setMuted(true);
    const { detach, hidden, makePlayer, player, tap } = mount(true);
    tap();
    expect(makePlayer).not.toHaveBeenCalled();
    santaAudio.setMuted(false);
    expect(player.paused).toBe(false);
    player.currentTime = 19;
    hidden(true);
    expect(player.paused).toBe(true);
    hidden(false);
    expect(player.paused).toBe(false);
    expect(player.currentTime).toBe(19);
    santaAudio.setMuted(true);
    hidden(true);
    hidden(false);
    expect(player.paused).toBe(true);
    detach();
    santaAudio.setMuted(false);
    expect(player.paused).toBe(true);
  });

  it('can retry a browser-blocked start on the next click', async () => {
    const { detach, player, tap } = mount();
    player.play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    tap();
    await Promise.resolve();
    tap();
    expect(player.paused).toBe(false);
    expect(player.play).toHaveBeenCalledTimes(2);
    detach();
  });

  it('pauses on pagehide, handles history restoration and stays silent after leaving', () => {
    const { detach, player } = mount(true);
    expect(player.paused).toBe(false);
    window.dispatchEvent(new Event('pagehide'));
    expect(player.paused).toBe(true);
    window.dispatchEvent(new Event('pageshow'));
    expect(player.paused).toBe(false);
    detach();
    window.dispatchEvent(new Event('pageshow'));
    expect(player.paused).toBe(true);
  });
});
