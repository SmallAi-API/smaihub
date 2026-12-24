import piano from './christmas-piano.mp3?url';
import { santaAudio } from './engine';

// Resolve from the Vite module even when Hono serves the document on a different port.
// The supplied recording is levelled to -26.5 LUFS in the asset, including for mobile Safari.
const musicUrl = new URL(piano, import.meta.url).href;

export function attachMusic(
  page: HTMLElement,
  activated = navigator.userActivation?.hasBeenActive ?? false,
) {
  let player: HTMLAudioElement | undefined;
  let away = false;
  let failed = false;
  const sync = () => {
    if (!activated || away || document.hidden || santaAudio.isMuted()) {
      player?.pause();
      return;
    }
    if (failed || (player && !player.paused)) return;
    try {
      if (!player) {
        player = new Audio();
        player.loop = true;
        player.src = musicUrl;
      }
      // A browser may require another gesture after navigation or a suspended tab.
      void player.play().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'NotSupportedError') failed = true;
      });
    } catch {
      failed = true;
    }
  };
  const interact = (event: Event) => {
    if (!(event.target instanceof Node) || !page.contains(event.target)) return;
    if (
      event instanceof KeyboardEvent &&
      (event.repeat ||
        event.key === 'Tab' ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.target instanceof HTMLButtonElement)
    )
      return;
    activated = true;
    sync();
  };
  const hide = () => {
    away = true;
    sync();
  };
  const show = () => {
    away = false;
    sync();
  };
  // Bubble after the sound button has applied the user's new preference.
  window.addEventListener('click', interact);
  window.addEventListener('keydown', interact);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  document.addEventListener('visibilitychange', sync);
  const unsubscribe = santaAudio.subscribe(sync);
  sync();
  return () => {
    unsubscribe();
    window.removeEventListener('click', interact);
    window.removeEventListener('keydown', interact);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
    document.removeEventListener('visibilitychange', sync);
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
  };
}
