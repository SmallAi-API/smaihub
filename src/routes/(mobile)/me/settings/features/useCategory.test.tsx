import { cleanup, renderHook } from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mapFeatureFlagsEnvToState } from '@/config/featureFlags';
import { SettingsTabs } from '@/store/global/initialState';
import { initServerConfigStore, Provider } from '@/store/serverConfig/store';
import { useUserStore } from '@/store/user';

import { SettingsGroupKey, useCategory } from './useCategory';

vi.hoisted(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: vi.fn(() => null),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    },
  });
});

const navigate = vi.fn();
const mocks = vi.hoisted(() => ({ codingPlans: false }));

vi.mock('@/business/client/hooks/useCodingPlansTab', () => ({
  useCodingPlansTab: () => (mocks.codingPlans ? { label: 'Business tab' } : null),
}));

vi.mock('react-router', () => ({
  useNavigate: () => navigate,
}));

const createWrapper = (
  showProvider: boolean,
  enableBusinessFeatures = false,
  showApiKeyManage = false,
  enableGatewayMode = false,
) => {
  // Simulate a persisted configuration from before the API key flag was removed.
  const legacyFlags = { showApiKeyManage };
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <Provider
      createStore={() =>
        initServerConfigStore({
          serverConfig: {
            aiProvider: {},
            enableBusinessFeatures,
            enableGatewayMode,
            telemetry: {},
          },
          featureFlags: {
            ...mapFeatureFlagsEnvToState({ provider_settings: true }),
            ...legacyFlags,
            showProvider,
          },
        })
      }
    >
      {children}
    </Provider>
  );

  return Wrapper;
};

const initialUserStoreState = useUserStore.getState();

afterEach(() => {
  cleanup();
  navigate.mockReset();
  mocks.codingPlans = false;
  useUserStore.setState(initialUserStoreState, true);
});

describe('mobile settings useCategory', () => {
  it('keeps connection settings together without duplicate groups or entries', () => {
    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(true, true),
    });
    const groupKeys = result.current.map((group) => group.key);
    const itemKeys = result.current.flatMap((group) => group.items.map((item) => item.key));
    const connectionGroup = result.current.find(
      (group) => group.key === SettingsGroupKey.Connection,
    );

    expect(groupKeys).toEqual([
      SettingsGroupKey.General,
      SettingsGroupKey.Subscription,
      SettingsGroupKey.Agent,
      SettingsGroupKey.Resource,
      SettingsGroupKey.Connection,
      SettingsGroupKey.System,
    ]);
    expect(new Set(itemKeys).size).toBe(itemKeys.length);
    expect(connectionGroup?.items.map((item) => item.key)).toEqual([
      SettingsTabs.Mcp,
      SettingsTabs.Automations,
      SettingsTabs.Webhooks,
    ]);
    const resources = result.current.find((group) => group.key === SettingsGroupKey.Resource);
    expect(resources?.items.map((item) => item.key)).toEqual([
      SettingsTabs.Devices,
      SettingsTabs.SubscriptionAccounts,
      SettingsTabs.Environments,
    ]);
    expect(itemKeys).not.toContain(SettingsTabs.Creds);
    expect(itemKeys).toContain(SettingsTabs.Notification);
    expect(itemKeys).toContain(SettingsTabs.Trash);
    expect(itemKeys).toContain(SettingsTabs.Labs);
  });

  it('enables webhooks independently of business notifications', () => {
    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(true),
    });
    const keys = result.current.flatMap((group) => group.items.map((item) => item.key));
    expect(keys).toContain(SettingsTabs.Automations);
    expect(keys).toContain(SettingsTabs.Webhooks);
    expect(keys).not.toContain(SettingsTabs.Notification);
    expect(keys).not.toContain(SettingsTabs.Plans);
  });

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])('keeps personal API Key hidden (manage=%s, dev=%s)', (showApiKeyManage, isDevMode) => {
    const legacyGeneral = { isDevMode };
    useUserStore.setState({
      settings: {
        ...initialUserStoreState.settings,
        general: { ...initialUserStoreState.settings.general, ...legacyGeneral },
      },
    });

    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(true, true, showApiKeyManage),
    });
    const keys = result.current.flatMap((group) => group.items.map((item) => item.key));

    expect(keys).not.toContain(SettingsTabs.APIKey);
  });

  it.each([false, true])(
    'keeps desktop-only diagnostics off mobile when gateway mode is %s',
    (enableGatewayMode) => {
      const { result } = renderHook(() => useCategory(), {
        wrapper: createWrapper(true, false, false, enableGatewayMode),
      });
      const keys = result.current.flatMap((group) => group.items.map((item) => item.key));

      expect(keys).not.toContain(SettingsTabs.Advanced);
    },
  );

  it('keeps Provider visible and routes to the provider list when provider settings are enabled', () => {
    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(true),
    });

    const provider = result.current
      .flatMap((group) => group.items)
      .find((item) => item.key === SettingsTabs.Provider);

    expect(provider).toBeDefined();

    provider?.onClick?.();

    expect(navigate).toHaveBeenCalledWith('/settings/provider/all');
  });

  it('hides Provider when provider settings are disabled', () => {
    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(false),
    });

    const keys = result.current.flatMap((group) => group.items.map((item) => item.key));

    expect(keys).not.toContain(SettingsTabs.Provider);
  });

  it('always shows OAuth Apps', () => {
    const { result } = renderHook(() => useCategory(), {
      wrapper: createWrapper(true),
    });

    const systemGroup = result.current.find((group) => group.key === SettingsGroupKey.System);

    expect(systemGroup?.items.map((item) => item.key)).toContain(SettingsTabs.OAuthApps);
  });

  it('lists Coding Plans right after Plans, only where the slot supplies it', () => {
    const subscriptionKeys = () =>
      renderHook(() => useCategory(), { wrapper: createWrapper(true, true) })
        .result.current.find((group) => group.key === SettingsGroupKey.Subscription)
        ?.items.map((item) => item.key);

    expect(subscriptionKeys()).not.toContain(SettingsTabs.CodingPlans);

    mocks.codingPlans = true;
    const keys = subscriptionKeys() ?? [];
    expect(keys.indexOf(SettingsTabs.CodingPlans)).toBe(keys.indexOf(SettingsTabs.Plans) + 1);
    expect(keys).toContain(SettingsTabs.Referral);
    expect(keys).not.toContain(SettingsTabs.Invoices);
    expect(keys).not.toContain(SettingsTabs.Billing);
  });
});
