import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import enUS from '../../../../locales/en-US/home.json';
import zhCN from '../../../../locales/zh-CN/home.json';
import home from './home';

describe('home promotion banner translations', () => {
  it.each([
    ['default', home, 'Argon is now available'],
    ['en-US', enUS, 'Argon is now available'],
    ['zh-CN', zhCN, 'Argon 现已上线'],
  ])(
    'resolves promotion labels and interpolates the model name (%s)',
    async (_, resources, expectedLabel) => {
      const i18n = createInstance();
      await i18n.init({
        defaultNS: 'home',
        fallbackLng: false,
        keySeparator: false,
        lng: 'en',
        resources: { en: { home: resources } },
      });

      for (const key of [
        'homePromoBanner.cta',
        'homePromoBanner.dismiss',
        'homePromoBanner.error',
        'homePromoBanner.success',
      ] as const) {
        expect(i18n.t(key, { ns: 'home' })).not.toBe(key);
        expect(i18n.t(key, { ns: 'home' })).not.toBe('');
      }

      expect(i18n.t('homePromoBanner.label', { ns: 'home', model: 'Argon' })).toBe(expectedLabel);
    },
  );
});
