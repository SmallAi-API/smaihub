import { getModelKnowledgeCutoff } from '../const/knowledgeCutoff';
import type { ModelProvider } from '../const/modelProvider';
import { type AiFullModelCard, type LobeDefaultAiModelListItem } from '../types/aiModel';
import { default as newapi } from './newapi';
import { default as smai } from './smai';

type ModelProviderLoader = () => Promise<AiFullModelCard[]>;
type ModelsMap = Record<string, AiFullModelCard[]>;

export interface LoadModelsOptions {
  providerLoaders?: Partial<Record<ModelProvider, ModelProviderLoader | undefined>>;
}

const buildDefaultModelList = (map: ModelsMap): LobeDefaultAiModelListItem[] => {
  let models: LobeDefaultAiModelListItem[] = [];

  Object.entries(map).forEach(([provider, providerModels]) => {
    const newModels = providerModels.map((model) => ({
      ...model,
      abilities: model.abilities ?? {},
      enabled: model.enabled || false,
      knowledgeCutoff: model.knowledgeCutoff ?? getModelKnowledgeCutoff(model.id),
      providerId: provider,
      source: 'builtin',
    }));
    models = models.concat(newModels);
  });

  return models;
};

const staticModelMap: ModelsMap = {
  newapi,
  smai,
};

export const LOBE_DEFAULT_MODEL_LIST = buildDefaultModelList(staticModelMap);

let effortCardKeys: Set<string> | undefined;

/**
 * Whether the provider's card supplies a model's `settings.reasoningEffort`:
 * the bundled card for `providerId/id` declares one, or the provider is
 * LobeHub, whose model list is managed server-side so its cards always apply.
 * A card without a spec does not count: a user row's legacy effort param
 * (e.g. OpenRouter `openai/o3-mini`, written by the remote model fetch) is the
 * only source of that model's levels, merged over the spec-less card.
 */
export const providerCardDeclaresEffort = (providerId: string, id: string) => {
  if (providerId === 'lobehub') return true;
  effortCardKeys ??= new Set(
    LOBE_DEFAULT_MODEL_LIST.filter((m) => !!m.settings?.reasoningEffort).map(
      (m) => `${m.providerId}/${m.id}`,
    ),
  );
  return effortCardKeys.has(`${providerId}/${id}`);
};

export const loadModels = async (
  options?: LoadModelsOptions,
): Promise<LobeDefaultAiModelListItem[]> => {
  const providerLoaders = options?.providerLoaders;
  if (!providerLoaders || Object.keys(providerLoaders).length === 0) {
    return LOBE_DEFAULT_MODEL_LIST;
  }

  const validProviderLoaders = Object.entries(providerLoaders).flatMap(([provider, loader]) =>
    typeof loader === 'function' ? ([[provider as ModelProvider, loader]] as const) : [],
  );

  if (validProviderLoaders.length === 0) {
    return LOBE_DEFAULT_MODEL_LIST;
  }

  const modelMap = { ...staticModelMap };
  const entries = await Promise.all(
    validProviderLoaders.map(async ([provider, loader]) => [provider, await loader()] as const),
  );

  for (const [provider, models] of entries) {
    modelMap[provider] = models;
  }

  return buildDefaultModelList(modelMap);
};
export { gptImage1Schema, gptImage2Schema } from '../const/imageParameters';
export { default as ai21 } from './ai21';
export { default as ai302 } from './ai302';
export { default as ai360 } from './ai360';
export { default as aihubmix } from './aihubmix';
export { default as akashchat } from './akashchat';
export { default as antgroup } from './antgroup';
export { default as anthropic } from './anthropic';
export { default as azure } from './azure';
export { default as azureai } from './azureai';
export { default as baichuan } from './baichuan';
export { default as bailiancodingplan } from './bailianCodingPlan';
export { default as bedrock } from './bedrock';
export { default as bfl } from './bfl';
export { default as cerebras } from './cerebras';
export { default as chatgpt } from './chatGPT';
export { default as cloudflare } from './cloudflare';
export { default as cohere } from './cohere';
export { default as cometapi } from './cometapi';
export { default as comfyui } from './comfyui';
export { default as deepseek } from './deepseek';
export { default as doubaospeech } from './doubaospeech';
export { default as elevenlabs } from './elevenlabs';
export { default as fal, fluxSchnellParamsSchema } from './fal';
export { default as fireworksai } from './fireworksai';
export { default as fishaudio } from './fishaudio';
export { default as giteeai } from './giteeai';
export { default as github } from './github';
export { default as githubcopilot } from './githubCopilot';
export { default as glmcodingplan } from './glmCodingPlan';
export { default as google } from './google';
export { default as groq } from './groq';
export { default as higress } from './higress';
export { default as huggingface } from './huggingface';
export { default as hunyuan } from './hunyuan';
export { default as infiniai } from './infiniai';
export { default as internlm } from './internlm';
export { default as jina } from './jina';
export { default as kimicodingplan } from './kimiCodingPlan';
export { default as lmstudio } from './lmstudio';
export { default as lobebase } from './lobebase';
export { default as longcat } from './longcat';
export { default as magpie } from './magpie';
export { default as meta } from './meta';
export { default as minimax } from './minimax';
export { default as minimaxcodingplan } from './minimaxCodingPlan';
export { default as mistral } from './mistral';
export { default as modelscope } from './modelscope';
export { default as moonshot } from './moonshot';
export { default as nebius } from './nebius';
export { default as newapi } from './newapi';
export { default as novita } from './novita';
export { default as nvidia } from './nvidia';
export { default as ollama } from './ollama';
export { default as ollamacloud } from './ollamacloud';
export { default as openai, openaiChatModels } from './openai';
export { default as opencodecodingplan } from './opencodeCodingPlan';
export { default as opencodezen } from './opencodeZen';
export { default as openrouter } from './openrouter';
export { default as perplexity } from './perplexity';
export { default as ppio } from './ppio';
export { default as qiniu } from './qiniu';
export { default as qwen } from './qwen';
export { default as replicate } from './replicate';
export { default as sambanova } from './sambanova';
export { default as search1api } from './search1api';
export { default as sensenova } from './sensenova';
export { default as siliconcloud } from './siliconcloud';
export { default as smai } from './smai';
export { default as spark } from './spark';
export { default as stepfun } from './stepfun';
export { default as straico } from './straico';
export { default as streamlake } from './streamlake';
export { default as supergrok } from './superGrok';
export { default as taichu } from './taichu';
export { default as tencentcloud } from './tencentcloud';
export { default as togetherai } from './togetherai';
export { typeSafeModels as typesafe } from './typesafe';
export { default as unsloth } from './unsloth';
export { default as upstage } from './upstage';
export { default as v0 } from './v0';
export { default as vercelaigateway } from './vercelaigateway';
export { default as vertexai } from './vertexai';
export { default as vllm } from './vllm';
export { default as volcengine } from './volcengine';
export { default as volcenginecodingplan } from './volcengineCodingPlan';
export { default as wenxin } from './wenxin';
export { default as xai } from './xai';
export { default as xiaomimimo } from './xiaomimimo';
export { default as xinference } from './xinference';
export { default as zenmux } from './zenmux';
export { default as zeroone } from './zeroone';
export { default as zhipu } from './zhipu';
