import { describe, expect, it } from 'vitest';

import doubaoSpeechModels from '../aiModels/doubaospeech';
import fishAudioModels from '../aiModels/fishaudio';
import { ModelProvider } from '../const/modelProvider';
import DoubaoSpeechProviderCard from './doubaospeech';
import FishAudioProviderCard from './fishaudio';
import {
  DoubaoSpeechProviderCard as ExportedDoubaoCard,
  FishAudioProviderCard as ExportedFishCard,
} from './index';

describe.each([
  {
    apiKeyUrl: 'https://fish.audio/app/api-keys',
    card: FishAudioProviderCard,
    cards: fishAudioModels,
    enumValue: ModelProvider.FishAudio,
    exported: ExportedFishCard,
    id: 'fishaudio',
    models: ['s2.1-pro', 'drama-3', 's2-pro', 's1'],
    name: 'Fish Audio',
    proxy: 'https://api.fish.audio',
  },
  {
    apiKeyUrl: 'https://console.volcengine.com/speech/new',
    card: DoubaoSpeechProviderCard,
    cards: doubaoSpeechModels,
    enumValue: ModelProvider.DoubaoSpeech,
    exported: ExportedDoubaoCard,
    id: 'doubaospeech',
    models: ['seed-tts-2.0'],
    name: 'Doubao Speech',
    proxy: 'https://openspeech.bytedance.com',
  },
])('$name provider', ({ apiKeyUrl, card, cards, enumValue, exported, id, models, name, proxy }) => {
  it(`is registered under the ${id} id`, () => {
    expect(enumValue).toBe(id);
    expect(exported).toBe(card);
    expect(exported.id).toBe(id);
  });

  it('is a server-side TTS provider without checker or model fetcher', () => {
    expect(card).toMatchObject({ apiKeyUrl, chatModels: [], name });
    expect(card.description).toBeTruthy();
    expect(card.settings).toMatchObject({
      proxyUrl: { placeholder: proxy },
      showAddNewModel: false,
      showChecker: false,
      showModelFetcher: false,
    });
    expect(card.settings.sdkType).toBeUndefined();
    expect(card.checkModel).toBeUndefined();
    expect(card.settings.disableBrowserRequest).toBe(true);
  });

  it('bundles only TTS model cards', () => {
    expect(cards.map((item) => item.id)).toEqual(models);
    expect(cards.every((item) => item.type === 'tts')).toBe(true);
  });
});

it('keeps Doubao Speech separate from Volcengine Ark', () => {
  expect(ModelProvider.DoubaoSpeech).not.toBe(ModelProvider.Volcengine);
});
