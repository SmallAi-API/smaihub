export const credentialFormMessages = {
  'creds.local.encryptionUnavailable':
    'This server cannot encrypt credentials. Ask your administrator to check the vault key.',
  'creds.local.envHint':
    'Environment variables are encrypted and stored here. Agents cannot use them yet.',
  'creds.local.headerHint':
    'Only approve calls to trusted HTTPS MCP services. They receive all headers saved here.',
  'creds.local.configError':
    'Could not verify where your credentials will be saved. Try loading the server settings again.',
  'creds.local.title': 'Personal vault',
  'creds.local.market': 'Official Market',
  'creds.local.notice':
    'SMAIHub encrypts the values on this server. Names and descriptions are visible to the assistant. Approve each use of HTTP headers for an HTTPS MCP tool. Environment variables can only be stored for now.',
  'creds.local.marketNotice':
    'These credentials belong to your Market account. Chat still uses your personal vault.',
  'creds.local.writeOnly': 'Saved values are hidden. Edit to replace them.',
  'creds.local.revoke': 'Revoke pending approvals',
  'creds.local.revoked': 'Unused approvals revoked',
  'creds.local.noGrant': 'No unused approvals',
  'creds.local.revokeError': 'Could not revoke approvals. Try again.',
  'creds.local.saveError': 'Could not save. Check the field names and values and try again.',
  'creds.agent.desc':
    'All credentials, including new ones, are on by default. Turn one off to hide it from this agent and prevent it from loading the credential.',
  'creds.agent.empty': 'Add credentials to your vault to manage them here.',
  'creds.agent.group': 'Credentials for this agent',
  'creds.agent.noneEnabled': 'No credentials enabled for this agent',
  'creds.agent.title': 'Credentials',
  'creds.agent.toolDisabled':
    'The Credentials tool is off. Enable it in Tools and connectors to let this agent load credentials.',
  'creds.form.addEnvVar': 'Add variable',
  'creds.form.addHeader': 'Add header',
  'creds.form.cancel': 'Cancel',
  'creds.form.connectionRequired': 'Please select an OAuth connection',
  'creds.form.envVars': 'Environment variables',
  'creds.form.file': 'Credential file',
  'creds.form.fileRequired': 'Please upload a file',
  'creds.form.headers': 'Headers',
  'creds.form.name': 'Display name',
  'creds.form.nameRequired': 'Display name is required',
  'creds.form.pairDuplicate':
    'Row {{row}} repeats a name. Use a different name or remove this row.',
  'creds.form.pairIncomplete':
    'Enter both a name and a value in row {{row}}, or clear both fields.',
  'creds.form.pairRequired': 'Enter at least one name and value.',
  'creds.form.removePair': 'Remove',
  'creds.form.save': 'Save',
  'creds.form.selectConnection': 'Select OAuth connection',
  'creds.form.selectConnectionPlaceholder': 'Choose a connected account',
  'creds.form.selectedFile': 'Selected file',
  'creds.form.submit': 'Create',
  'creds.form.uploadDesc': 'Supports JSON, PEM, and other credential file formats',
  'creds.form.uploadHint': 'Click or drag file to upload',
  'creds.form.usage': 'Usage notes',
  'creds.form.usageHint':
    'Agents use these notes to decide when to use this credential. Keep keys and passwords out of the notes.',
  'creds.form.usagePlaceholder':
    'For example, use this with the infra CLI to check deployment status in staging.',
  'creds.form.valuePlaceholder': 'Enter value',
  'creds.form.valuesDesc.kv-env':
    'Set as environment variables when an agent uses this credential.',
  'creds.form.valuesDesc.kv-header':
    'Sent as HTTP request headers when an agent uses this credential.',
};
