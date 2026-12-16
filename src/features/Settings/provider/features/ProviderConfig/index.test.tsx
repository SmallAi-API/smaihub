import { MotionProvider } from '@lobehub/ui';
import { act, render as renderUI, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ProviderConfig from './index';

const render = (ui: ReactNode) => renderUI(<MotionProvider motion={m}>{ui}</MotionProvider>);
const update = vi.fn();
const confirm = vi.hoisted(() => vi.fn());
vi.mock('@lobehub/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  confirmModal: confirm,
  toast: { error: vi.fn() },
}));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => ({ allowed: true }) }));
vi.mock('@/libs/trpc/client', () => ({
  lambdaQuery: { oauthDeviceFlow: { getAuthStatus: { useQuery: () => ({}) } } },
}));
vi.mock('@/store/aiInfra', () => ({
  useAiInfraStore: () => [
    { hasApiKey: true, keyVaults: { apiKey: 'saved-key', baseURL: 'https://example.org/v1' } },
    update,
    true,
    false,
    false,
  ],
}));
vi.mock('@/store/serverConfig', () => ({
  serverConfigSelectors: {},
  useServerConfigStore: () => false,
}));
vi.mock('@/styles/density', () => ({ useInterfaceDensity: () => 'default' }));
vi.mock('./Checker', () => ({ default: () => null }));
vi.mock('./EnableSwitch', () => ({ default: () => null }));
vi.mock('./OAuthDeviceFlowAuth', () => ({ default: () => null }));
vi.mock('./UpdateProviderInfo', () => ({ default: () => null }));

describe('ProviderConfig', () => {
  beforeEach(() => {
    update.mockReset().mockResolvedValue(undefined);
    confirm.mockReset();
  });

  it('prefills custom credentials and persists the user choice below the key and above the checker', async () => {
    const user = userEvent.setup();
    render(<ProviderConfig id="my-proxy" name="Proxy" settings={{}} source="custom" />);
    const key = screen.getByDisplayValue('saved-key');
    const toggle = screen.getByRole('switch', { checked: true });
    expect(screen.getByText('providerModels.config.fetchOnClient.title')).toBeInTheDocument();
    expect(screen.getByText('providerModels.config.fetchOnClient.desc')).toBeInTheDocument();
    expect(key.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      toggle.compareDocumentPosition(screen.getByText('providerModels.config.checker.title')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(toggle);
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        'my-proxy',
        expect.objectContaining({
          fetchOnClient: false,
          keyVaults: expect.objectContaining({ apiKey: 'saved-key' }),
        }),
      ),
    );
  });

  it('requires confirmation to remove a stored key and ignores empty input', async () => {
    const user = userEvent.setup();
    render(<ProviderConfig id="smai" name="smai.ai" settings={{}} />);
    const input = screen.getByPlaceholderText('providerModels.config.apiKey.saved');
    await user.click(input);
    await user.tab();
    expect(update).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'providerModels.config.apiKey.remove' }));
    expect(update).not.toHaveBeenCalled();
    await act(async () => confirm.mock.calls[0][0].onOk());
    expect(update).toHaveBeenCalledWith('smai', { keyVaults: { apiKey: null } });
  });

  it('keeps a failed replacement masked and allows retrying', async () => {
    update.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    render(<ProviderConfig id="smai" name="smai.ai" settings={{}} />);
    const input = screen.getByPlaceholderText('providerModels.config.apiKey.saved');
    await user.type(input, 'replacement{Enter}');
    expect(input).toHaveValue('replacement');
    expect(input).toHaveAttribute('type', 'password');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByPlaceholderText('providerModels.config.apiKey.saved')).toHaveValue(''),
    );
    expect(update).toHaveBeenCalledTimes(2);
  });

  it.each(['smai', 'newapi'])(
    'never prefills saved keys and clears the masked replacement on save for %s',
    async (id) => {
      const user = userEvent.setup();
      render(<ProviderConfig id={id} name={id} settings={{}} />);

      const input = screen.getByPlaceholderText('providerModels.config.apiKey.saved');
      expect(input).toHaveValue('');
      expect(screen.queryByDisplayValue('saved-key')).toBeNull();
      expect(screen.queryByText('providerModels.config.fetchOnClient.title')).toBeNull();
      const expectMasked = () => {
        expect(input).toHaveAttribute('type', 'password');
        expect(screen.queryByRole('button', { name: /show password|hide password/i })).toBeNull();
      };

      expectMasked();
      await user.clear(input);
      await user.type(input, 'typed');
      expect(input).toHaveValue('typed');
      expectMasked();
      await user.paste('-pasted');
      expect(input).toHaveValue('typed-pasted');
      expectMasked();
      await user.tab();
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(id, { keyVaults: { apiKey: 'typed-pasted' } }),
      );
      expect(screen.getByPlaceholderText('providerModels.config.apiKey.saved')).toHaveValue('');
      expect(update).toHaveBeenCalledOnce();
    },
  );
});
