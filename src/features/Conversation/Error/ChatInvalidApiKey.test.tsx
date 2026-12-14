import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import error from '../../../../locales/zh-CN/error.json';
import ChatInvalidAPIKey from './ChatInvalidApiKey';

const navigate = vi.fn();
const i18n = createInstance();

vi.unmock('react-i18next');
vi.mock('@/features/Workspace/useWorkspaceAwareNavigate', () => ({
  useWorkspaceAwareNavigate: () => navigate,
}));
vi.mock('../store', () => ({
  dataSelectors: {
    getDbMessageById: (id: string) => () =>
      id === 'missing' ? undefined : { provider: id === 'msg-1' ? 'smai' : 'newapi' },
    getDisplayMessageById: () => () => undefined,
  },
  useConversationStore: (selector: (state: unknown) => unknown) =>
    selector({ deleteMessage: vi.fn() }),
}));

beforeAll(async () => {
  await i18n.init({ lng: 'zh-CN', resources: { 'zh-CN': { error } } });
});

describe('ChatInvalidAPIKey', () => {
  it.each([
    { id: 'msg-1', logo: '/logo.png', name: 'smai.ai', provider: undefined, target: 'smai' },
    { id: 'msg-2', logo: '/smallai.png', name: 'SmallAi', provider: 'openai', target: 'newapi' },
    { id: 'missing', logo: '/smallai.png', name: 'SmallAi', provider: 'newapi', target: 'newapi' },
  ])(
    'shows the requested provider for $id and links to its settings',
    ({ id, logo, name, provider, target }) => {
      render(
        <I18nextProvider i18n={i18n}>
          <ChatInvalidAPIKey id={id} provider={provider} />
        </I18nextProvider>,
      );

      expect(screen.getByText(`使用 ${name} API 密钥`)).toBeInTheDocument();
      expect(screen.getByText('输入你的 API 密钥以开始会话')).toBeInTheDocument();
      expect(screen.getByAltText(name)).toHaveAttribute('src', logo);
      fireEvent.click(screen.getByRole('button', { name: '前往设置' }));
      expect(navigate).toHaveBeenLastCalledWith(`/settings/provider/${target}`);
    },
  );
});
