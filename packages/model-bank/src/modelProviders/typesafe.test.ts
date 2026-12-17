import { describe, expect, it } from 'vitest';

import { typeSafeModels } from '../aiModels/typesafe';
import { ModelProvider } from '../const/modelProvider';
import { TypeSafeProvider } from './typesafe';

describe('TypeSafeProvider', () => {
  it('defines the TypeSafe provider settings', () => {
    expect(TypeSafeProvider).toMatchObject({
      id: ModelProvider.TypeSafe,
      name: 'TypeSafe',
      settings: { showChecker: false, showModelFetcher: false },
    });
  });

  it.each(['jev-1.16.0', 'jev-1.14.0'])('includes %s as an enabled decision model', (id) => {
    expect(typeSafeModels.find((model) => model.id === id)).toMatchObject({
      enabled: true,
      isOfficial: true,
      type: 'decision',
    });
  });
});
