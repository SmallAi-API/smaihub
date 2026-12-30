import type * as LobeUi from '@lobehub/ui';
import { MotionProvider } from '@lobehub/ui';
import { render, screen } from '@testing-library/react';
import { motion } from 'motion/react';
import { describe, expect, it, vi } from 'vitest';

import { TurnOnGuideContent } from './TurnOnGuide';

const close = vi.hoisted(() => vi.fn());
vi.mock('@lobehub/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof LobeUi>()),
  useModalContext: () => ({ close }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name ? `${key}:${options.name}` : key,
  }),
}));

const renderGuide = () =>
  render(
    <MotionProvider motion={motion}>
      <TurnOnGuideContent name={'innei-pc'} />
    </MotionProvider>,
  );

describe('TurnOnGuideContent', () => {
  it('names the PC and lists the three steps to take there, in order', () => {
    renderGuide();

    expect(screen.getByText('streaming.remoteControlGuide.intro:innei-pc')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'streaming.remoteControlGuide.step1',
      'streaming.remoteControlGuide.step2',
      'streaming.remoteControlGuide.step3',
    ]);
  });

  it('closes on Got it', () => {
    renderGuide();
    screen.getByRole('button', { name: 'streaming.remoteControlGuide.ok' }).click();

    expect(close).toHaveBeenCalledOnce();
  });
});
