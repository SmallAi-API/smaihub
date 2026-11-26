import type { TabsItem } from '@lobehub/ui';
import { expectTypeOf, it } from 'vitest';

import type { ChatSettingsTabs } from '@/store/global/initialState';

import type { useCategory } from './useCategory';

it('returns tab items with settings keys', () => {
  expectTypeOf<ReturnType<typeof useCategory>>().toExtend<
    (TabsItem & { key: ChatSettingsTabs })[]
  >();
});
