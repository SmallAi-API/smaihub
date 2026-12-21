import { nanoBanana3Parameters } from '../../const/imageParameters';
import type { AIChatModelCard, AIImageModelCard } from '../../types/aiModel';
import { nanoBanana21Parameters } from './parameters';

export const geminiChatModels: AIChatModelCard[] = [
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
      'Gemini Helium succeeds Gemini 4 Hydrogen, delivering high intelligence with speed and efficiency for high-volume workloads, parallel subagents, coding, and complex everyday tasks.',
    displayName: 'Gemini 4 Helium',
    enabled: true,
    family: 'gemini',
    id: 'gemini-4-helium',
    knowledgeCutoff: '2026-03',
    maxOutput: 65_536,
    /** Global endpoint rates, matching the Gemini API ($1.50 input / $7.50 output / $0.075 cached).
     * Explicit caching is not supported.
     * @see https://ai.google.dev/gemini-api/docs/models/gemini-helium#pricing
     */
    releasedAt: '2026-12-18',
    settings: {
      disabledParams: ['temperature', 'top_p'],
      extendParams: ['urlContext'],
      reasoningEffort: { default: 'high', levels: ['minimal', 'low', 'medium', 'high', 'xhigh'] },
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
    contextWindowTokens: 1_048_576,
    description:
      'Gemini 4 Neon sits between Hydrogen and Carbon, bringing near-Carbon quality to complex software engineering, knowledge work and science workflows at faster speeds and lower cost.',
    displayName: 'Gemini 4 Neon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-neon',
    maxOutput: 65_536,
    /** Global endpoint rates, matching the Gemini API; OpenRouter's `google-vertex/global`
     * endpoint lists the same $3 / $15 / $0.15 cached.
     * @see https://ai.google.dev/gemini-api/docs/pricing
     */
    releasedAt: '2026-11-26',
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
    // https://ai.google.dev/gemini-api/docs/models/gemini-4-hydrogen
    contextWindowTokens: 1_048_576,
    description:
      'Gemini 4 Hydrogen brings fast, efficient intelligence to everyday coding, agentic workflows, and multimodal reasoning, with four configurable thinking levels.',
    displayName: 'Gemini 4 Hydrogen',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-hydrogen',
    // Synchronous limit; long decode requires background execution or continuation.
    maxOutput: 65_536,
    releasedAt: '2026-11-12',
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
      functionCall: true,
      reasoning: true,
      search: true,
      structuredOutput: true,
      vision: true,
    },
    contextWindowTokens: 1_048_576,
    description:
      "Gemini 4 Carbon is Google's strongest model, with state-of-the-art cybersecurity and long-horizon capabilities for sustained agentic coding, multimodal knowledge work, and scientific reasoning.",
    displayName: 'Gemini 4 Carbon',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-4',
    id: 'gemini-4-carbon',
    maxOutput: 65_536,
    // https://openrouter.ai/api/v1/models/google/gemini-4-carbon/endpoints
    releasedAt: '2026-11-11',
    // OpenRouter forwards `thinkingLevel` as `reasoning.effort`. `urlContext` is a Gemini API
    // tool OpenRouter does not proxy, so it is left out.
    settings: {
      disabledParams: ['temperature', 'top_p'],
      reasoningEffort: { default: 'high', levels: ['low', 'medium', 'high'] },
      searchImpl: 'params',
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
    releasedAt: '2026-10-14',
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
    description:
      "Gemini 3.8 Flash is Google's most intelligent Flash model, engineered for long-horizon software engineering, autonomous agents, and complex enterprise workflows.",
    displayName: 'Gemini 3.8 Flash',
    enabled: true,
    family: 'gemini',
    generation: 'gemini-3.8',
    id: 'gemini-3.8-flash',
    knowledgeCutoff: '2026-03',
    maxOutput: 65_536,
    // Introductory pricing, in effect through 2026-12-31. From 2027-01-01 standard rates apply:
    // input 1.5 / output 7.5 / cacheRead 0.15 / cacheWrite lookup { '1h': 1 } (per million tokens).
    // See https://cloud.google.com/vertex-ai/generative-ai/pricing
    releasedAt: '2026-09-02',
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
      // no functionCall: the model does not support function calling
      imageOutput: true,
      reasoning: true,
      search: true,
      vision: true,
    },
    contextWindowTokens: 131_072 + 65_536,
    description:
      'Nano Banana 3 is Google’s most precise image model, editing a single object while keeping the rest of the scene intact, with transparent backgrounds, layer decomposition and stronger multi-turn consistency.',
    displayName: 'Nano Banana 3',
    enabled: true,
    family: 'gemini',
    id: 'gemini-nano-banana-3',
    isOfficial: true,
    maxOutput: 65_536,
    // The chat `imageResolution` control offers the image page's 1K–8K from this list.
    parameters: { resolution: nanoBanana3Parameters.resolution },
    // https://aistudio.google.com/docs/models/gemini-nano-banana-3 ($0.0336 per 1K image).
    // The per-image estimate adds ~550 thinking tokens measured at the default `medium` level.
    releasedAt: '2026-12-08',
    settings: {
      // `imageResolution`, not `imageResolution2`: the API rejects `512` ("Image size 512 is not supported").
      extendParams: ['imageAspectRatio2', 'imageResolution'],
      reasoningEffort: { default: 'medium', levels: ['minimal', 'medium', 'high'] },
      searchImpl: 'params',
      searchProvider: 'google',
    },
    type: 'chat',
  },
];

export const geminiImageModels: AIImageModelCard[] = [
  {
    description:
      'Nano Banana 2.1 generates and edits images at 1K, 2K, and 4K, with improved text rendering, character consistency, and support for up to 14 reference images.',
    displayName: 'Nano Banana 2.1',
    enabled: true,
    id: 'gemini-nano-banana-2.1',
    parameters: nanoBanana21Parameters,
    releasedAt: '2026-10-09',
    type: 'image',
  },
  {
    displayName: 'Nano Banana 3',
    id: 'gemini-nano-banana-3:image',
    isOfficial: true,
    type: 'image',
    enabled: true,
    description:
      'Nano Banana 3 is Google’s most precise image model, editing a single object while keeping the rest of the scene intact, with transparent backgrounds, layer decomposition and output up to 8K.',
    releasedAt: '2026-12-08',
    parameters: nanoBanana3Parameters,
  },
];
