import { describe, expect, it } from 'vitest';

import LobeBase from './lobebase';

describe('LobeBase provider', () => {
  it('checks the connection with a model it bundles', async () => {
    const { default: models } = await import('../aiModels/lobebase');

    expect(models.map((model) => model.id)).toContain(LobeBase.checkModel);
  });
});
