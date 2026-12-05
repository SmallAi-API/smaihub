import { describe, expect, it } from 'vitest';

import elevenLabsModels from '../aiModels/elevenlabs';
import { ModelProvider } from '../const/modelProvider';
import ElevenLabsProviderCard from './elevenlabs';
import { ElevenLabsProviderCard as ExportedCard } from './index';

describe('ElevenLabs provider', () => {
  it('is registered under the elevenlabs id', () => {
    expect(ModelProvider.ElevenLabs).toBe('elevenlabs');
    expect(ExportedCard).toBe(ElevenLabsProviderCard);
    expect(ExportedCard.id).toBe('elevenlabs');
  });

  it('asks only for an API key and keeps requests on the server', () => {
    expect(ElevenLabsProviderCard).toMatchObject({
      apiKeyUrl: 'https://elevenlabs.io/app/settings/api-keys',
      chatModels: [],
      name: 'ElevenLabs',
      url: 'https://elevenlabs.io',
    });
    expect(ElevenLabsProviderCard.description).toBeTruthy();
    expect(ElevenLabsProviderCard.settings).toMatchObject({
      proxyUrl: { placeholder: 'https://api.elevenlabs.io' },
      showChecker: false,
      showModelFetcher: false,
    });
    // No chat model to check against and no OpenAI-compatible SDK.
    expect(ElevenLabsProviderCard.settings.sdkType).toBeUndefined();
    expect(ElevenLabsProviderCard.checkModel).toBeUndefined();
    expect(ElevenLabsProviderCard.settings.disableBrowserRequest).toBe(true);
  });

  it('bundles only TTS model cards', () => {
    expect(elevenLabsModels.length).toBeGreaterThanOrEqual(3);
    expect(elevenLabsModels.every((card) => card.type === 'tts')).toBe(true);
    expect(elevenLabsModels.map((card) => card.id)).toEqual(
      expect.arrayContaining(['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_turbo_v2_5']),
    );
  });
});
