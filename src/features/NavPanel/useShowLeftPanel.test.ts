import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGlobalStore } from '@/store/global';

import { useShowLeftPanel } from './useShowLeftPanel';

let pathname = '/';

vi.mock('react-router', () => ({
  useLocation: () => ({ pathname }),
}));

vi.mock('@/business/client/hooks/useActiveWorkspaceSlug', () => ({
  useActiveWorkspaceSlug: () => 'lobe-team',
}));

const setShowLeftPanel = (showLeftPanel: boolean) =>
  useGlobalStore.setState((s) => ({ status: { ...s.status, showLeftPanel } }));

describe('useShowLeftPanel', () => {
  beforeEach(() => {
    pathname = '/';
    setShowLeftPanel(true);
  });

  it('follows the saved preference on ordinary routes', () => {
    pathname = '/lobe-team/resource';
    const { result, rerender } = renderHook(() => useShowLeftPanel());
    expect(result.current).toBe(true);

    setShowLeftPanel(false);
    rerender();
    expect(result.current).toBe(false);
  });

  it.each(['/agent/santa-2026', '/lobe-team/agent/santa-2026/'])(
    'uses the full window for %s and restores the ordinary agent sidebar on exit',
    (path) => {
      pathname = path;
      const { result, rerender } = renderHook(() => useShowLeftPanel());
      expect(result.current).toBe(false);
      expect(useGlobalStore.getState().status.showLeftPanel).toBe(true);

      pathname = '/agent/santa-2026-other';
      rerender();
      expect(result.current).toBe(true);
      pathname = '/agent/santa-2026/docs';
      rerender();
      expect(result.current).toBe(true);
    },
  );

  it('hides the panel on an artboard page without changing the preference', () => {
    pathname = '/lobe-team/artboards/art-1';
    const { result } = renderHook(() => useShowLeftPanel());

    expect(result.current).toBe(false);
    expect(useGlobalStore.getState().status.showLeftPanel).toBe(true);
  });
});
