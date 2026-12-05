import { getDefaultModelProviderList } from 'model-bank/modelProviders';

const locales: Record<`${string}.description`, string> = {};

const providers = getDefaultModelProviderList();

providers.forEach((provider) => {
  if (!provider.description) return;
  locales[`${provider.id}.description`] = provider.description;
});

export default locales;
