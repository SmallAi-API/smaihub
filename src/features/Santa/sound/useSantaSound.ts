import { useEffect, useRef, useSyncExternalStore } from 'react';

import { santaAudio } from './engine';
import { attachMusic } from './music';

export const useSantaMuted = () =>
  useSyncExternalStore(santaAudio.subscribe, santaAudio.isMuted, () => false);

// Share a single audio lifetime across the welcome, conversation and opened gift.
export function useSoundUnlock(enabled: boolean) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const page = root.current;
    if (!enabled || !page) return;
    const stopMusic = attachMusic(page);
    const unlock = () => santaAudio.unlock();
    page.addEventListener('pointerdown', unlock, { capture: true, once: true });
    page.addEventListener('keydown', unlock, { capture: true, once: true });
    return () => {
      page.removeEventListener('pointerdown', unlock, { capture: true });
      page.removeEventListener('keydown', unlock, { capture: true });
      stopMusic();
      santaAudio.dispose();
    };
  }, [enabled]);
  return root;
}
