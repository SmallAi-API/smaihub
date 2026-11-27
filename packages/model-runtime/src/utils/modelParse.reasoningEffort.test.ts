import { describe, expect, it } from 'vitest';

import { processMultiProviderModelList } from './modelParse';

describe('reasoning effort for refreshed aggregator models', () => {
  it.each(['smai', 'newapi'] as const)(
    'keeps the Grok 4.6 levels declared by %s',
    async (provider) => {
      const [model] = await processMultiProviderModelList([{ id: 'grok-4.6' }], provider);

      expect(model.settings?.reasoningEffort).toEqual({
        default: 'high',
        levels: ['low', 'medium', 'high'],
      });
    },
  );
});
