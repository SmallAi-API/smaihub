import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { FaviconProvider, useFaviconSetters, useFaviconState } from './FaviconProvider';

const iconSelector = 'link[rel="icon"], link[rel="shortcut icon"]';

afterEach(() => {
  cleanup();
  document.head.querySelectorAll(iconSelector).forEach((link) => link.remove());
});

it('uses a shipped development icon on startup and when a chat starts or stops', () => {
  const { result } = renderHook(() => ({ ...useFaviconSetters(), ...useFaviconState() }), {
    wrapper: FaviconProvider,
  });
  const icons = import.meta.glob('/public/favicon*.ico');
  act(() => result.current.setIsDevMode(true));

  for (const state of ['default', 'progress', 'default'] as const) {
    act(() => result.current.setFavicon(state));
    expect(result.current.currentState).toBe(state);
    const links = document.head.querySelectorAll<HTMLLinkElement>(iconSelector);
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(Object.keys(icons)).toContain(`/public${new URL(link.href).pathname}`);
    }
  }
});
