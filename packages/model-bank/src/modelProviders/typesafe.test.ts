import { describe, expect, it } from 'vitest';

import { typeSafeModels } from '../aiModels/typesafe';
import { ModelProvider } from '../const/modelProvider';
import { TypeSafeProvider } from './typesafe';

describe('TypeSafeProvider', () => {
  it('defines a provider card and bundles Jev 1.14', () => {
    expect(TypeSafeProvider).toMatchObject({
      id: ModelProvider.TypeSafe,
      name: 'TypeSafe',
      settings: { showChecker: false, showModelFetcher: false },
    });
    expect(typeSafeModels.find((model) => model.id === 'jev-1.14.0')).toMatchObject({
      enabled: true,
      type: 'decision',
    });
  });
});
