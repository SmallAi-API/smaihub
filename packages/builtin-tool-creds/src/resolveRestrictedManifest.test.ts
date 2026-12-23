import { describe, expect, it } from 'vitest';

import { CredsManifest } from './manifest';
import { resolveCredsManifest, resolveCredsRestrictedManifest } from './resolveRestrictedManifest';
import { buildCredsSystemPrompt, systemPrompt } from './systemRole';
import { CredsApiName } from './types';

const allApiNames = CredsManifest.api.map((api) => api.name);
const withoutForm = allApiNames.filter(
  (name) =>
    name !== CredsApiName.requestCredsInput && name !== CredsApiName.callConnectorWithCredential,
);

describe('vault source and tool exposure', () => {
  const apiNames = (credentialSource: 'market' | 'local' | 'local-client' | 'oauth-only') =>
    resolveCredsManifest({ credentialSource })
      ?.api.map((api) => api.name)
      .sort();
  const oauth = [CredsApiName.connectComposioService, CredsApiName.initiateOAuthConnect];
  it('exposes binding only in interactive personal server chats', () => {
    expect(apiNames('local')).toEqual(
      [...oauth, CredsApiName.requestCredsInput, CredsApiName.callConnectorWithCredential].sort(),
    );
    expect(apiNames('local-client')).toEqual([...oauth, CredsApiName.requestCredsInput].sort());
    expect(apiNames('oauth-only')).toEqual([...oauth].sort());
    expect(apiNames('market')).toEqual(
      allApiNames.filter((name) => name !== CredsApiName.callConnectorWithCredential).sort(),
    );
  });
  it('never offers personal credentials to unattended operations', () => {
    const manifest = resolveCredsRestrictedManifest({
      allowedApiNames: oauth,
      restriction: 'unattended',
    });
    expect(manifest?.systemRole).not.toContain('{{CREDS_LIST}}');
    expect(manifest?.api.map((api) => api.name).sort()).toEqual([...oauth].sort());
    expect(resolveCredsManifest({ credentialSource: 'market' })?.systemRole).not.toContain(
      'callConnectorWithCredential',
    );
  });
});

describe('resolveCredsRestrictedManifest', () => {
  it('sends a Channel run to the credential card when the Channel offers it', () => {
    const manifest = resolveCredsRestrictedManifest({
      allowedApiNames: withoutForm,
      channelApis: ['readMessages', 'requestCredential'],
      restriction: 'unattended',
    });

    expect(manifest?.api.map((api) => api.name)).toEqual(withoutForm);
    expect(manifest?.systemRole).toBe(buildCredsSystemPrompt('channelCard'));
    expect(manifest?.systemRole).toContain('`requestCredential`');
    expect(manifest?.systemRole).not.toContain('requestCredsInput');
    // The saved credentials stay listed: the run uses them instead of guessing keys.
    expect(manifest?.systemRole).toContain('{{CREDS_LIST}}');
  });

  it('only says what is missing when no card can be posted', () => {
    for (const channelApis of [[], ['readMessages']]) {
      const manifest = resolveCredsRestrictedManifest({
        allowedApiNames: withoutForm,
        channelApis,
        restriction: 'unattended',
      });
      expect(manifest?.systemRole).toBe(buildCredsSystemPrompt('none'));
      expect(manifest?.systemRole).not.toContain('requestCredsInput');
      expect(manifest?.systemRole).not.toContain('requestCredential');
      expect(manifest?.systemRole).toContain('{{CREDS_LIST}}');
    }
  });

  it('leaves other subsets and restrictions to the caller', () => {
    expect(
      resolveCredsRestrictedManifest({ allowedApiNames: withoutForm, restriction: 'agentShare' }),
    ).toBeUndefined();
    expect(
      resolveCredsRestrictedManifest({
        allowedApiNames: withoutForm.slice(1),
        restriction: 'unattended',
      }),
    ).toBeUndefined();
    expect(
      resolveCredsRestrictedManifest({ allowedApiNames: allApiNames, restriction: 'unattended' }),
    ).toBeUndefined();
  });
});

describe('buildCredsSystemPrompt', () => {
  it('keeps the secure form as the default', () => {
    expect(systemPrompt).toBe(buildCredsSystemPrompt('form'));
    expect(CredsManifest.systemRole).toBe(systemPrompt);
    expect(systemPrompt).toContain('requestCredsInput({ key: "openai"');
    expect(systemPrompt).toContain('<credential_collection_triggers>');
  });
});
