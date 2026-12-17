import { describe, expect, it } from 'vitest';

import { typeSafeModels } from '../aiModels/typesafe';
import { ModelProvider } from '../const/modelProvider';
import { getDefaultModelProviderList, LOBE_DEFAULT_MODEL_LIST } from '.';
import { TypeSafeProvider } from './typesafe';

describe('TypeSafeProvider', () => {
  it('is registered as a configurable provider with Jev 1.16 and Jev 1.14', () => {
    expect(getDefaultModelProviderList()).toContain(TypeSafeProvider);
    expect(TypeSafeProvider).toMatchObject({
      id: ModelProvider.TypeSafe,
      name: 'TypeSafe',
      settings: { showChecker: false, showModelFetcher: false },
    });
    expect(
      LOBE_DEFAULT_MODEL_LIST.find(
        (model) => model.providerId === ModelProvider.TypeSafe && model.id === 'jev-1.16.0',
      ),
    ).toMatchObject({ enabled: true, isOfficial: true, type: 'decision' });
    expect(
      LOBE_DEFAULT_MODEL_LIST.find(
        (model) => model.providerId === ModelProvider.TypeSafe && model.id === 'jev-1.14.0',
      ),
    ).toMatchObject({ enabled: true, isOfficial: true, type: 'decision' });
  });
});
