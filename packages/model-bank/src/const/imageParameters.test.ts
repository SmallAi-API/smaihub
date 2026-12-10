import { describe, expect, it } from 'vitest';

import { allModels } from '../aiModels/google';
import { geminiImageModels } from '../aiModels/smai/gemini';
import { extractDefaultValues } from '../standard-parameters';
import {
  nanoBanana2LiteParameters,
  nanoBanana2Parameters,
  nanoBananaParameters,
  nanoBananaProParameters,
} from './imageParameters';

describe('thinkingLevel presets', () => {
  it('offers minimal and high for Nano Banana 2', () => {
    expect(nanoBanana2Parameters.thinkingLevel).toEqual({
      default: 'minimal',
      enum: ['minimal', 'high'],
    });
  });

  it('offers minimal and high for Nano Banana 2 Lite', () => {
    expect(nanoBanana2LiteParameters.thinkingLevel).toEqual({
      default: 'minimal',
      enum: ['minimal', 'high'],
    });
  });

  it('offers the documented levels and resolutions for Nano Banana 2.1', () => {
    const model = allModels.find(({ id }) => id === 'gemini-nano-banana-2.1:image');
    if (model?.type !== 'image' || !model.parameters) {
      throw new Error('Nano Banana 2.1 image card is missing');
    }

    expect(model.parameters.thinkingLevel).toEqual({
      default: 'medium',
      enum: ['minimal', 'medium', 'high'],
    });
    expect(model.parameters.resolution).toEqual({
      default: '1K',
      enum: ['1K', '2K', '4K'],
    });
    expect(extractDefaultValues(model.parameters)).toMatchObject({
      resolution: '1K',
      thinkingLevel: 'medium',
    });
  });

  it.each([
    { models: allModels, provider: 'Google' },
    { models: geminiImageModels, provider: 'SMai' },
  ])(
    'offers 8K, selectable thinking, and 14 references for Nano Banana 3 on $provider',
    ({ models }) => {
      const model = models.find(({ id }) => id === 'gemini-nano-banana-3:image');
      if (model?.type !== 'image' || !model.parameters) {
        throw new Error('Nano Banana 3 image card is missing');
      }

      expect(model.parameters.resolution).toEqual({
        default: '1K',
        enum: ['1K', '2K', '4K', '8K'],
      });
      expect(model.parameters.thinkingLevel).toEqual({
        default: 'medium',
        enum: ['minimal', 'medium', 'high'],
      });
      expect(model.parameters.imageUrls).toEqual({ default: [], maxCount: 14 });
    },
  );

  it('uses the provider default for Nano Banana Pro', () => {
    expect(nanoBananaProParameters.thinkingLevel).toBeUndefined();
    expect(extractDefaultValues(nanoBananaProParameters)).not.toHaveProperty('thinkingLevel');
  });

  it('leaves Nano Banana on the provider default', () => {
    expect(nanoBananaParameters.thinkingLevel).toBeUndefined();
  });
});
