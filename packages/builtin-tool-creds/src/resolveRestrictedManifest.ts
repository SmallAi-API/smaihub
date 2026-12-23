import { ChannelApiName } from '@lobechat/const';
import type { BuiltinManifestResolver, BuiltinRestrictedManifestResolver } from '@lobechat/types';

import { CredsManifest } from './manifest';
import { buildCredsSystemPrompt, personalCredsPrompt } from './systemRole';
import { CredsApiName } from './types';

const oauthApis = new Set<string>([
  CredsApiName.connectComposioService,
  CredsApiName.initiateOAuthConnect,
]);

/** Specialize a copy. The registry still owns the full set for authorization checks. */
export const resolveCredsManifest: BuiltinManifestResolver = ({ credentialSource = 'market' }) => {
  const market = credentialSource === 'market';
  return {
    ...CredsManifest,
    api: CredsManifest.api.filter(({ name }) =>
      market
        ? name !== CredsApiName.callConnectorWithCredential
        : oauthApis.has(name) ||
          (name === CredsApiName.requestCredsInput && credentialSource !== 'oauth-only') ||
          (name === CredsApiName.callConnectorWithCredential && credentialSource === 'local'),
    ),
    systemRole: market
      ? buildCredsSystemPrompt('form', false)
      : personalCredsPrompt(credentialSource),
  };
};

/** Unattended calls never collect secrets or request a binding. */
const unattendedApiNames = new Set<string>(
  CredsManifest.api
    .map((api) => api.name)
    .filter(
      (name) =>
        name !== CredsApiName.requestCredsInput &&
        name !== CredsApiName.callConnectorWithCredential,
    ),
);

const matchesExactApiSet = (apiNames: readonly string[], expected: ReadonlySet<string>) => {
  const actual = new Set(apiNames);
  return actual.size === expected.size && [...actual].every((apiName) => expected.has(apiName));
};

/**
 * An unattended run cannot hold the secure form open, so the instructions that send the model to
 * it are swapped for the way this run can still ask: the Channel's credential card when the run
 * answers in a Channel and is offered it, otherwise only saying what is missing. Any other subset
 * returns `undefined`, so the caller keeps the full instructions and names what is missing.
 */
export const resolveCredsRestrictedManifest: BuiltinRestrictedManifestResolver = ({
  allowedApiNames,
  channelApis,
  restriction,
}) => {
  if (restriction !== 'unattended') return undefined;
  if (matchesExactApiSet(allowedApiNames, oauthApis))
    return resolveCredsManifest({ credentialSource: 'oauth-only' }) ?? undefined;
  if (!matchesExactApiSet(allowedApiNames, unattendedApiNames)) return undefined;

  return {
    ...CredsManifest,
    api: CredsManifest.api.filter((api) => unattendedApiNames.has(api.name)),
    systemRole: buildCredsSystemPrompt(
      channelApis?.includes(ChannelApiName.requestCredential) ? 'channelCard' : 'none',
    ),
  };
};
