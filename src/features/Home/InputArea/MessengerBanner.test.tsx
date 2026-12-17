// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { InputBanner } from './InputBanner';

const updateSystemStatus = vi.hoisted(() => vi.fn());
vi.mock('@/store/global', () => ({
  useGlobalStore: Object.assign(() => updateSystemStatus, {
    getState: () => ({ status: { dismissedBannerIds: ['older'] } }),
  }),
}));
vi.mock('@/store/global/selectors', () => ({ systemStatusSelectors: {} }));
vi.mock('@lobehub/ui', () => ({
  ActionIcon: ({ onClick, title }: { onClick: () => void; title: string }) => (
    <button onClick={onClick}>{title}</button>
  ),
  createStaticStyles: () => ({}),
}));

it('dismisses the input banner without triggering its destination or losing previous dismissals', () => {
  const navigate = vi.fn();
  render(
    <InputBanner dismissId="messenger-v2" dismissTitle="Dismiss" testId="banner" onClick={navigate}>
      Apps
    </InputBanner>,
  );
  fireEvent.click(screen.getByText('Dismiss'));
  expect(updateSystemStatus).toHaveBeenCalledWith({
    dismissedBannerIds: ['older', 'messenger-v2'],
  });
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Apps'));
  expect(navigate).toHaveBeenCalledOnce();
});
