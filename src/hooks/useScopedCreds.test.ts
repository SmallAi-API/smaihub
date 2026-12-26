import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CREDS_FOR_CONTEXT_SWR_KEY,
  PERSONAL_CREDS_SWR_KEY,
  useCredsForContext,
  usePersonalCreds,
} from './useScopedCreds';

const { mockUseClientDataSWR } = vi.hoisted(() => ({ mockUseClientDataSWR: vi.fn() }));

vi.mock('@/business/client/hooks/useActiveWorkspaceId', () => ({
  useActiveWorkspaceId: () => undefined,
}));
vi.mock('@/store/user', () => ({ useUserStore: () => 'owner' }));
vi.mock('@/store/user/selectors', () => ({ userProfileSelectors: { userId: vi.fn() } }));
const config = vi.hoisted(() => ({ source: 'local' as 'local' | 'market' | null | undefined }));
vi.mock('@/store/serverConfig', () => ({ useServerConfigStore: () => config.source }));

vi.mock('@/libs/swr', () => ({ mutate: vi.fn(), useClientDataSWR: mockUseClientDataSWR }));
vi.mock('@/libs/trpc/client', () => ({ lambdaClient: {} }));

describe('useScopedCreds', () => {
  beforeEach(() => {
    config.source = 'local';
    mockUseClientDataSWR.mockReset();
    mockUseClientDataSWR.mockReturnValue({ data: undefined, isLoading: false });
  });

  // `useClientDataSWR` adds the active workspace id to array keys; the raw TRPC
  // query key it replaces had no workspace dimension, so a list fetched in one
  // workspace kept being served after switching to another.
  it('fetches the run-scope list through the workspace-aware SWR hook', () => {
    renderHook(() => useCredsForContext());

    expect(mockUseClientDataSWR).toHaveBeenCalledWith(
      [CREDS_FOR_CONTEXT_SWR_KEY, 'owner', 'local'],
      expect.any(Function),
    );
  });

  it('never falls back to a Market read when config is pending or failed', () => {
    config.source = undefined;
    const { result, rerender } = renderHook(() => useCredsForContext());
    expect(result.current.isLoading).toBe(true);
    config.source = null;
    rerender();
    expect(result.current.error).toBeDefined();
    expect(mockUseClientDataSWR.mock.calls.every(([key]) => key === null)).toBe(true);
  });

  it('skips the run-scope fetch when disabled', () => {
    renderHook(() => useCredsForContext(false));

    expect(mockUseClientDataSWR).toHaveBeenCalledWith(null, expect.any(Function));
  });

  it('skips the personal list until the task credential picker enables it', () => {
    const { rerender } = renderHook((enabled: boolean) => usePersonalCreds(enabled), {
      initialProps: false,
    });

    expect(mockUseClientDataSWR).toHaveBeenLastCalledWith(null, expect.any(Function));
    rerender(true);
    expect(mockUseClientDataSWR).toHaveBeenLastCalledWith(
      [PERSONAL_CREDS_SWR_KEY, 'owner'],
      expect.any(Function),
    );
  });

  it('fetches the personal list through the workspace-aware SWR hook', () => {
    renderHook(() => usePersonalCreds());

    expect(mockUseClientDataSWR).toHaveBeenCalledWith(
      [PERSONAL_CREDS_SWR_KEY, 'owner'],
      expect.any(Function),
    );
  });
});
