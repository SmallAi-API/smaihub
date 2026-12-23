import { ENABLE_BUSINESS_FEATURES } from '@lobechat/business-const';

import { appEnv } from '@/envs/app';

/** Explicit, stable source selection. A failed request must never select another vault. */
export const usesPersonalVault = (workspaceId?: string | null) =>
  !workspaceId &&
  (appEnv.SMAIHUB_PERSONAL_VAULT ?? (ENABLE_BUSINESS_FEATURES ? 'market' : 'local')) === 'local';
