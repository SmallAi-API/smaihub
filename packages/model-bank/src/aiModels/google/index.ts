import {
  nanoBanana2LiteParameters,
  nanoBanana2Parameters,
  nanoBananaParameters,
  nanoBananaProParameters,
} from '../../const/imageParameters';
import type { ModelParamsSchema } from '../../standard-parameters';
import type { AIChatModelCard, AIImageModelCard } from '../../types';
import { gemini3ChatModels } from './gemini3';
import { gemini25ChatModels } from './gemini25';
import { googleTTSModels } from './tts';
import { googleVideoModels } from './video';

/**
 * gemini implicit caching not extra cost
 * https://openrouter.ai/docs/features/prompt-caching#implicit-caching
 */

const googleChatModels: AIChatModelCard[] = [
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    contextWindowTokens: 1_048_576,
    description:
      'Gemini 4 Argon is built for complex software engineering, mathematics, scientific reasoning, and autonomous multi-step agent tasks, with multimodal input and text output.',
    displayName: 'Gemini 4 Argon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-argon',
    // Synchronous output limit; background Interactions decoding is not enabled.
    maxOutput: 65_536,
    // Introductory USD rates through 2026-11-30. From 2026-12-01:
    // input 4 / cacheRead 0.2 / output 20 per million tokens. Thinking is billed as output.
    // Implicit caching requires 4,096 prompt tokens; explicit caching is unsupported.
    // https://ai.google.dev/gemini-api/docs/models/gemini-4-argon
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.1, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 10, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'medium', levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    contextWindowTokens: 1_048_576 + 65_536,
    description: 'Points to gemini-3.1-pro-preview',
    displayName: 'Gemini Pro Latest',
    family: 'gemini',
    id: 'gemini-pro-latest',
    knowledgeCutoff: '2025-01',
    maxOutput: 65_536,
    pricing: {
      units: [
        {
          name: 'textInput_cacheRead',
          strategy: 'tiered',
          tiers: [
            { rate: 0.31, upTo: 200_000 },
            { rate: 0.625, upTo: 'infinity' },
          ],
          unit: 'millionTokens',
        },
        {
          name: 'textInput',
          strategy: 'tiered',
          tiers: [
            { rate: 1.25, upTo: 200_000 },
            { rate: 2.5, upTo: 'infinity' },
          ],
          unit: 'millionTokens',
        },
        {
          name: 'textOutput',
          strategy: 'tiered',
          tiers: [
            { rate: 10, upTo: 200_000 },
            { rate: 15, upTo: 'infinity' },
          ],
          unit: 'millionTokens',
        },
      ],
    },
    settings: {
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'high', levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    contextWindowTokens: 1_048_576 + 65_536,
    description: 'Points to gemini-3.8-flash',
    displayName: 'Gemini Flash Latest',
    family: 'gemini',
    id: 'gemini-flash-latest',
    knowledgeCutoff: '2026-03',
    maxOutput: 65_536,
    // Introductory pricing, in effect through 2026-12-31. From 2027-01-01 standard rates apply:
    // input 1.5 / output 7.5 / cacheRead 0.15 / cacheWrite lookup { '1h': 1 } (per million tokens).
    // See https://ai.google.dev/gemini-api/docs/pricing
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.075, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0.75, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 0.75, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 0.75, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 0.75, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 3.75, strategy: 'fixed', unit: 'millionTokens' },
        {
          lookup: { prices: { '1h': 0.5 }, pricingParams: ['ttl'] },
          name: 'textInput_cacheWrite',
          strategy: 'lookup',
          unit: 'millionTokens',
        },
      ],
    },
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    contextWindowTokens: 1_048_576 + 65_536,
    description: 'Points to gemini-3.5-flash-lite',
    displayName: 'Gemini Flash-Lite Latest',
    family: 'gemini',
    id: 'gemini-flash-lite-latest',
    knowledgeCutoff: '2026-03',
    maxOutput: 65_536,
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.03, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0.3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 0.3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 0.3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 0.3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 2.5, strategy: 'fixed', unit: 'millionTokens' },
        {
          lookup: { prices: { '1h': 1 }, pricingParams: ['ttl'] },
          name: 'textInput_cacheWrite',
          strategy: 'lookup',
          unit: 'millionTokens',
        },
      ],
    },
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'minimal', levels: ['minimal', 'low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    // Same unified 1M window as Argon: 64K output by default, up to 1M with long decode.
    // https://ai.google.dev/gemini-api/docs/models/gemini-4-carbon
    contextWindowTokens: 1_048_576,
    description:
      "Gemini 4 Carbon is Google's strongest model, with state-of-the-art cybersecurity and long-horizon capabilities for sustained agentic coding, multimodal knowledge work, and scientific reasoning.",
    displayName: 'Gemini 4 Carbon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-carbon',
    isOfficial: true,
    maxOutput: 65_536,
    /** Standard rates from 2026-12-01, after the $2 / $10 / $0.10 introductory period ended.
     * Explicit caching is not supported, so there is no cache-write price.
     * @see https://ai.google.dev/gemini-api/docs/pricing
     */
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 20, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    releasedAt: '2026-11-10',
    // Sampling parameters are ignored by the API.
    // https://ai.google.dev/gemini-api/docs/latest-model
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'high', levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    // Unified 1M window shared by input, thinking and output: 64K output per synchronous request,
    // up to 1M with long decode.
    // https://ai.google.dev/gemini-api/docs/models/gemini-4-neon
    contextWindowTokens: 1_048_576,
    description:
      'Gemini 4 Neon sits between Hydrogen and Carbon, bringing near-Carbon quality to complex software engineering, knowledge work and science workflows at faster speeds and lower cost.',
    displayName: 'Gemini 4 Neon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-neon',
    isOfficial: true,
    maxOutput: 65_536,
    /** Explicit caching is not supported, so there is no cache-write price.
     * @see https://ai.google.dev/gemini-api/docs/pricing
     */
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.15, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 15, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    releasedAt: '2026-11-18',
    // Thinking levels are low / medium / high (default) / xhigh; `minimal` is rejected and
    // sampling parameters are ignored. https://ai.google.dev/gemini-api/docs/whats-new-gemini-4-neon
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'high', levels: ['low', 'medium', 'high', 'xhigh'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    // Unified 1M window shared by input, thinking and output; a response defaults to 64K output
    // and can go up to 1M with long decode.
    // https://ai.google.dev/gemini-api/docs/models/gemini-4-argon
    contextWindowTokens: 1_048_576,
    description:
      "Gemini 4 Argon is Google's flagship reasoning model, built for complex software engineering, deep math and science, autonomous multi-step agents, and long decode up to 1M tokens.",
    displayName: 'Gemini 4 Argon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-argon',
    isOfficial: true,
    knowledgeCutoff: '2026-03',
    maxOutput: 65_536,
    /** Standard rates from 2026-12-01, after the $2 / $10 / $0.10 introductory period ended.
     * Explicit caching is not supported, so there is no cache-write price.
     * @see https://ai.google.dev/gemini-api/docs/pricing
     */
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 4, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 20, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    releasedAt: '2026-10-13',
    // Sampling parameters are ignored by the API.
    // https://ai.google.dev/gemini-api/docs/latest-model
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'medium', levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      audio: true,
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      video: true,
      vision: true,
    },
    // Unified 1M window shared by input, thinking and output: 64K output per synchronous request,
    // up to 1M with long decode.
    // https://aistudio.google.com/docs/models/gemini-4-hydrogen
    contextWindowTokens: 1_048_576,
    description:
      'Gemini 4 Hydrogen is the fastest and most affordable Gemini 4 model, built for everyday coding, agents and high-volume multimodal work at Flash speed.',
    displayName: 'Gemini 4 Hydrogen',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-hydrogen',
    isOfficial: true,
    maxOutput: 65_536,
    /** One rate for every input modality, with no introductory period.
     * Explicit caching is not supported, so there is no cache-write price.
     * @see https://aistudio.google.com/docs/pricing
     */
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0.075, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'videoInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'audioInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 7.5, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    releasedAt: '2026-11-12',
    // Thinking levels are low / medium / high / xhigh; the docs do not state a default, so the
    // API default applies.
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { levels: ['low', 'medium', 'high', 'xhigh'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  ...gemini3ChatModels,
  {
    abilities: {
      functionCall: true,
      reasoning: true,
      search: true,
      vision: true,
    },
    contextWindowTokens: 262_144 + 32_768,
    displayName: 'Gemma 4 26B A4B IT',
    family: 'gemma',
    generation: 'gemma-4',
    id: 'gemma-4-26b-a4b-it',
    knowledgeCutoff: '2025-01',
    maxOutput: 32_768,
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    settings: {
      reasoningEffort: { default: 'minimal', levels: ['minimal', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  {
    abilities: {
      functionCall: true,
      reasoning: true,
      search: true,
      vision: true,
    },
    contextWindowTokens: 262_144 + 32_768,
    displayName: 'Gemma 4 31B IT',
    family: 'gemma',
    generation: 'gemma-4',
    id: 'gemma-4-31b-it',
    knowledgeCutoff: '2025-01',
    maxOutput: 32_768,
    pricing: {
      units: [
        { name: 'textInput_cacheRead', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 0, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    settings: {
      reasoningEffort: { default: 'minimal', levels: ['minimal', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
  ...gemini25ChatModels,
];

// Common parameters for Imagen models
export const imagenGenParameters: ModelParamsSchema = {
  aspectRatio: {
    default: '1:1',
    enum: ['1:1', '16:9', '9:16', '3:4', '4:3'],
  },
  prompt: { default: '' },
};

const googleImageModels: AIImageModelCard[] = [
  {
    displayName: 'Nano Banana 2.1',
    id: 'gemini-nano-banana-2.1:image',
    isOfficial: true,
    type: 'image',
    enabled: true,
    description:
      'Nano Banana 2.1 is an update to Nano Banana 2 with better visual quality, prompt adherence, multi-turn character consistency and text rendering across 1K, 2K and 4K output.',
    releasedAt: '2026-10-06',
    // Output resolutions are 1K / 2K / 4K only (no 512).
    parameters: {
      ...nanoBanana2Parameters,
      resolution: { default: '1K', enum: ['1K', '2K', '4K'] },
    },
    pricing: {
      approximatePricePerImage: 0.0336,
      units: [
        { name: 'imageOutput', rate: 30, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 7.5, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
  {
    displayName: 'Nano Banana 2',
    id: 'gemini-3.1-flash-image:image',
    isOfficial: true,
    type: 'image',
    enabled: true,
    description:
      "Gemini 3.1 Flash Image (Nano Banana 2) is Google's fastest native image generation model with thinking support, conversational image generation and editing.",
    releasedAt: '2026-05-28',
    parameters: nanoBanana2Parameters,
    pricing: {
      approximatePricePerImage: 0.067,
      units: [
        { name: 'imageOutput', rate: 60, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 0.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 3, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
  {
    displayName: 'Nano Banana 2',
    id: 'gemini-3.1-flash-image-preview:image',
    type: 'image',
    description:
      "Gemini 3.1 Flash Image (Nano Banana 2) is Google's fastest native image generation model with thinking support, conversational image generation and editing.",
    releasedAt: '2026-02-26',
    parameters: nanoBanana2Parameters,
    pricing: {
      approximatePricePerImage: 0.067,
      units: [
        { name: 'imageOutput', rate: 60, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0.25, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
  {
    displayName: 'Nano Banana 2 Lite',
    id: 'gemini-3.1-flash-lite-image:image',
    isOfficial: true,
    type: 'image',
    enabled: true,
    description:
      "Gemini 3.1 Flash Lite Image (Nano Banana 2 Lite) is Google's fastest and most cost-efficient image generation model, built for high-volume generation and editing.",
    releasedAt: '2026-06-30',
    parameters: nanoBanana2LiteParameters,
    pricing: {
      approximatePricePerImage: 0.034,
      units: [
        { name: 'imageOutput', rate: 30, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 0.25, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageInput', rate: 0.25, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 1.5, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
  {
    displayName: 'Nano Banana Pro',
    id: 'gemini-3-pro-image-preview:image',
    isOfficial: true,
    type: 'image',
    enabled: true,
    description:
      'Gemini 3 Pro Image (Nano Banana Pro) is Google’s image generation model and also supports multimodal chat.',
    releasedAt: '2025-11-18',
    parameters: nanoBananaProParameters,
    pricing: {
      approximatePricePerImage: 0.134,
      units: [
        { name: 'imageOutput', rate: 120, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 12, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
  {
    displayName: 'Nano Banana',
    id: 'gemini-2.5-flash-image:image',
    isOfficial: true,
    type: 'image',
    description:
      'Nano Banana is Google’s newest, fastest, and most efficient native multimodal model, enabling conversational image generation and editing.',
    releasedAt: '2025-08-26',
    parameters: nanoBananaParameters,
    pricing: {
      approximatePricePerImage: 0.039,
      units: [
        { name: 'textInput', rate: 0.3, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 2.5, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'imageOutput', rate: 30, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
  },
];

export const allModels = [
  ...googleChatModels,
  ...googleImageModels,
  ...googleVideoModels,
  ...googleTTSModels,
];

export default allModels;
