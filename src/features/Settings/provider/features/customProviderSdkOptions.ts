import { customProviderSdkTypes } from 'model-bank/aiProvider';

const labels = {
  anthropic: 'Anthropic',
  azure: 'Azure OpenAI',
  cloudflare: 'Cloudflare',
  google: 'Google',
  ollama: 'Ollama',
  openai: 'OpenAI',
  qwen: 'Qwen',
  router: 'New API',
  volcengine: 'Volcengine',
};

export const CUSTOM_PROVIDER_SDK_OPTIONS = customProviderSdkTypes.map((value) => ({
  label: labels[value],
  value,
}));
