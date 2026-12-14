import { useCallback } from 'react';

import { useGlobalStore } from '@/store/global';
import { systemStatusSelectors } from '@/store/global/selectors';

import {
  HOME_COUNT_MAX,
  HOME_COUNT_MIN,
  HOME_CUSTOMIZE_DEFAULTS,
  HOME_PRESETS,
  type HomePresetKey,
  type HomeWidgetKey,
  isHomeMinimalLayout,
  isHomeWidgetHidden,
  resolveHomePreset,
} from './config';

export const toggleHiddenWidget = (hidden: string[], key: HomeWidgetKey): string[] =>
  hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key];

export const clampHomeCount = (value: number): number =>
  Math.min(HOME_COUNT_MAX, Math.max(HOME_COUNT_MIN, value));

interface HomeCustomization {
  applyPreset: (key: HomePresetKey) => void;
  hiddenWidgets: string[];
  isWidgetHidden: (key: HomeWidgetKey) => boolean;
  preset: HomePresetKey | undefined;
  recentsCount: number;
  reset: () => void;
  setRecentsCount: (value: number) => void;
  showPortrait: boolean;
  togglePortrait: () => void;
  toggleWidget: (key: HomeWidgetKey) => void;
}

export const useHomeMinimalLayout = (): boolean => {
  const hiddenWidgets = useGlobalStore(systemStatusSelectors.hiddenHomeWidgets);

  return isHomeMinimalLayout(hiddenWidgets);
};

export const useHomeCustomization = (): HomeCustomization => {
  const hiddenWidgets = useGlobalStore(systemStatusSelectors.hiddenHomeWidgets);
  const recentsCount = useGlobalStore(systemStatusSelectors.homeRecentsCount);
  const showPortrait = useGlobalStore(systemStatusSelectors.showHomePortrait);
  const updateSystemStatus = useGlobalStore((s) => s.updateSystemStatus);

  const toggleWidget = useCallback(
    (key: HomeWidgetKey) => {
      updateSystemStatus(
        { hiddenHomeWidgets: toggleHiddenWidget(hiddenWidgets, key), homeCustomized: true },
        'homeCustomize',
      );
    },
    [hiddenWidgets, updateSystemStatus],
  );

  const togglePortrait = useCallback(() => {
    updateSystemStatus({ homeCustomized: true, showHomePortrait: !showPortrait }, 'homeCustomize');
  }, [showPortrait, updateSystemStatus]);

  const setRecentsCount = useCallback(
    (value: number) => {
      updateSystemStatus(
        { homeCustomized: true, homeRecentsCount: clampHomeCount(value) },
        'homeCustomize',
      );
    },
    [updateSystemStatus],
  );

  const applyPreset = useCallback(
    (key: HomePresetKey) => {
      const preset = HOME_PRESETS[key];

      updateSystemStatus(
        {
          hiddenHomeWidgets: [...preset.hiddenWidgets],
          homeCustomized: true,
          homeRecentsCount: preset.count,
          showHomePortrait: preset.showPortrait,
        },
        'homeCustomize',
      );
    },
    [updateSystemStatus],
  );

  const reset = useCallback(() => {
    // Back on the defaults, the page follows them again when they change.
    updateSystemStatus({ ...HOME_CUSTOMIZE_DEFAULTS, homeCustomized: false }, 'homeCustomize');
  }, [updateSystemStatus]);

  const isWidgetHidden = useCallback(
    (key: HomeWidgetKey) => isHomeWidgetHidden(key, hiddenWidgets),
    [hiddenWidgets],
  );

  return {
    applyPreset,
    hiddenWidgets,
    isWidgetHidden,
    preset: resolveHomePreset({ hiddenWidgets, showPortrait }),
    recentsCount,
    reset,
    setRecentsCount,
    showPortrait,
    toggleWidget,
    togglePortrait,
  };
};
