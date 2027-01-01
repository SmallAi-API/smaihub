import type { ChatModelCard, ModelProviderCard } from '../types';
import NewAPIProvider from './newapi';
import SMAIProvider from './smai';

/**
 * @deprecated
 */
export const LOBE_DEFAULT_MODEL_LIST: ChatModelCard[] = [
  SMAIProvider.chatModels,
  NewAPIProvider.chatModels,
].flat();

export const DEFAULT_MODEL_PROVIDER_LIST = [SMAIProvider, NewAPIProvider];

export const getDefaultModelProviderList = (): ModelProviderCard[] => DEFAULT_MODEL_PROVIDER_LIST;

export const filterEnabledModels = (provider: ModelProviderCard) => {
  return provider.chatModels.filter((v) => v.enabled).map((m) => m.id);
};

const getProviderSettings = (id: string) =>
  getDefaultModelProviderList().find((provider) => provider.id === id)?.settings;

/** See `AiProviderSettings.acceptDeploymentName`. */
export const isProviderAcceptDeploymentName = (id: string) =>
  !!getProviderSettings(id)?.acceptDeploymentName;

/**
 * Whether the provider picks Responses or Chat Completions per model while its switch is
 * untouched. See `AiProviderSettings.responsesApiModels`.
 */
export const isProviderResponsesApiPerModel = (id: string) =>
  !!getProviderSettings(id)?.responsesApiModels?.length;

export const isProviderDisableBrowserRequest = (id: string) => {
  const provider = getDefaultModelProviderList().find(
    (v) => v.id === id && (v.disableBrowserRequest || v.settings?.disableBrowserRequest),
  );
  return !!provider;
};

/**
 * Providers that run on the user's own machine: requests leave from the device
 * unless `fetchOnClient` says otherwise (a desktop app or a deployment that
 * proxies them sets it to `false`).
 *
 * magpie belongs here for the same reason: the user runs it, and it answers on
 * `127.0.0.1`. A deployment that reaches one elsewhere sets `MAGPIE_PROXY_URL`,
 * which arrives as `fetchOnClient: false` and keeps the requests on the server.
 */
const LOCAL_FETCH_ON_CLIENT_PROVIDERS = new Set(['lmstudio', 'magpie', 'ollama', 'unsloth']);

/** A provider the user or the deployment runs. It takes no key, only an address. */
export const isLocalProvider = (provider: string) => LOCAL_FETCH_ON_CLIENT_PROVIDERS.has(provider);

export interface ProviderFetchOnClientConfig {
  /** The user's choice, else the deployment's override for the provider. */
  fetchOnClient?: boolean;
  keyVaults?: { apiKey?: string; baseURL?: string };
}

/**
 * Whether requests to `provider` must leave from the user's device rather than
 * the server — the single rule the client and the server both apply, so the
 * server never relays a call the client did not prepare for (or the reverse).
 *
 * 1. A provider that disables browser requests always runs on the server.
 * 2. Local providers (magpie / Ollama / LM Studio / Unsloth) follow `fetchOnClient`, default the device.
 * 3. Neither a base URL nor an API key: the server's own configuration.
 * 4. Only a base URL: an endpoint the server may not reach, so the device.
 * 5. Otherwise `fetchOnClient`, default the server.
 */
export const isProviderFetchOnClient = (
  provider: string,
  config: ProviderFetchOnClientConfig | undefined,
): boolean => {
  if (isProviderDisableBrowserRequest(provider)) return false;

  if (isLocalProvider(provider)) return config?.fetchOnClient ?? true;

  const hasEndpoint = !!config?.keyVaults?.baseURL;
  const hasApiKey = !!config?.keyVaults?.apiKey;
  if (!hasEndpoint && !hasApiKey) return false;
  if (hasEndpoint && !hasApiKey) return true;

  return config?.fetchOnClient ?? false;
};

/**
 * Human-readable provider name for a provider id (`meta` → `Meta`). Unknown ids
 * (custom providers, typos) fall back to the id itself so callers always get a
 * non-empty label.
 */
export const getProviderDisplayName = (id: string) =>
  getDefaultModelProviderList().find((provider) => provider.id === id)?.name || id;

export const isProviderOAuthDeviceFlow = (id?: string) =>
  getDefaultModelProviderList().some(
    (provider) => provider.id === id && provider.settings?.authType === 'oauthDeviceFlow',
  );

export { default as Ai21ProviderCard } from './ai21';
export { default as Ai302ProviderCard } from './ai302';
export { default as Ai360ProviderCard } from './ai360';
export { default as AiHubMixProviderCard } from './aihubmix';
export { default as AkashChatProviderCard } from './akashchat';
export { default as AntGroupProviderCard } from './antgroup';
export { default as AnthropicProviderCard } from './anthropic';
export { default as AzureProviderCard } from './azure';
export { default as AzureAIProviderCard } from './azureai';
export { default as BaichuanProviderCard } from './baichuan';
export { default as BailianCodingPlanProviderCard } from './bailianCodingPlan';
export { default as BedrockProviderCard } from './bedrock';
export { default as BflProviderCard } from './bfl';
export { default as CerebrasProviderCard } from './cerebras';
export { default as ChatGPTProviderCard } from './chatGPT';
export { default as CloudflareProviderCard } from './cloudflare';
export { default as CohereProviderCard } from './cohere';
export { default as CometAPIProviderCard } from './cometapi';
export { default as ComfyUIProviderCard } from './comfyui';
export { default as DeepSeekProviderCard } from './deepseek';
export { default as DoubaoSpeechProviderCard } from './doubaospeech';
export { default as ElevenLabsProviderCard } from './elevenlabs';
export { default as FalProviderCard } from './fal';
export { default as FireworksAIProviderCard } from './fireworksai';
export { default as FishAudioProviderCard } from './fishaudio';
export { default as GiteeAIProviderCard } from './giteeai';
export { default as GithubProviderCard } from './github';
export { default as GithubCopilotProviderCard } from './githubCopilot';
export { default as GLMCodingPlanProviderCard } from './glmCodingPlan';
export { default as GoogleProviderCard } from './google';
export { default as GroqProviderCard } from './groq';
export { default as HigressProviderCard } from './higress';
export { default as HuggingFaceProviderCard } from './huggingface';
export { default as HunyuanProviderCard } from './hunyuan';
export { default as InfiniAIProviderCard } from './infiniai';
export { default as InternLMProviderCard } from './internlm';
export { default as JinaProviderCard } from './jina';
export { default as KimiCodingPlanProviderCard } from './kimiCodingPlan';
export { default as LMStudioProviderCard } from './lmstudio';
export { default as LobeBaseProviderCard } from './lobebase';
export { default as LobeHubProviderCard } from './lobehub';
export { default as MinimaxProviderCard } from './minimax';
export { default as MinimaxCodingPlanProviderCard } from './minimaxCodingPlan';
export { default as MistralProviderCard } from './mistral';
export { default as ModelScopeProviderCard } from './modelscope';
export { default as MoonshotProviderCard } from './moonshot';
export { default as NebiusProviderCard } from './nebius';
export { default as NewAPIProviderCard } from './newapi';
export { default as NovitaProviderCard } from './novita';
export { default as NvidiaProviderCard } from './nvidia';
export { default as OllamaProviderCard } from './ollama';
export { default as OllamaCloudProviderCard } from './ollamacloud';
export { default as OpenAIProviderCard } from './openai';
export { default as OpenCodeCodingPlanProviderCard } from './opencodeCodingPlan';
export { default as OpenCodeZenProviderCard } from './opencodeZen';
export { default as OpenRouterProviderCard } from './openrouter';
export { default as PerplexityProviderCard } from './perplexity';
export { default as PPIOProviderCard } from './ppio';
export { default as QiniuProviderCard } from './qiniu';
export { default as QwenProviderCard } from './qwen';
export { default as ReplicateProviderCard } from './replicate';
export { default as SambaNovaProviderCard } from './sambanova';
export { default as Search1APIProviderCard } from './search1api';
export { default as SenseNovaProviderCard } from './sensenova';
export { default as SiliconCloudProviderCard } from './siliconcloud';
export { default as SMAIProviderCard } from './smai';
export { default as SparkProviderCard } from './spark';
export { default as StepfunProviderCard } from './stepfun';
export { default as StraicoProviderCard } from './straico';
export { default as StreamLakeProviderCard } from './streamlake';
export { default as SuperGrokProviderCard } from './superGrok';
export { default as TaichuProviderCard } from './taichu';
export { default as TencentCloudProviderCard } from './tencentcloud';
export { default as TogetherAIProviderCard } from './togetherai';
export { default as UnslothProviderCard } from './unsloth';
export { default as UpstageProviderCard } from './upstage';
export { default as V0ProviderCard } from './v0';
export { default as VercelAIGatewayProviderCard } from './vercelaigateway';
export { default as VertexAIProviderCard } from './vertexai';
export { default as VLLMProviderCard } from './vllm';
export { default as VolcengineProviderCard } from './volcengine';
export { default as VolcengineCodingPlanProviderCard } from './volcengineCodingPlan';
export { default as WenxinProviderCard } from './wenxin';
export { default as XAIProviderCard } from './xai';
export { default as XiaomiMiMoProviderCard } from './xiaomimimo';
export { default as XinferenceProviderCard } from './xinference';
export { default as ZenMuxProviderCard } from './zenmux';
export { default as ZeroOneProviderCard } from './zeroone';
export { default as ZhiPuProviderCard } from './zhipu';
