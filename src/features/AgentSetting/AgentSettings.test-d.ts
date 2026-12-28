import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';

import type { ChatSettingsTabs } from '@/store/global/initialState';

import type AgentSettings from './AgentSettings';
import type AgentSettingsContent from './AgentSettingsContent';

it('uses the same chat settings tabs for the settings entry and its content', () => {
  expectTypeOf<ComponentProps<typeof AgentSettings>['tab']>().toEqualTypeOf<ChatSettingsTabs>();
  expectTypeOf<
    ComponentProps<typeof AgentSettingsContent>['tab']
  >().toEqualTypeOf<ChatSettingsTabs>();
});
