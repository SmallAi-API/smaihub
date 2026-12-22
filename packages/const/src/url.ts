import urlJoin from 'url-join';

export const OFFICIAL_URL = 'https://www.smallai.asia';
export const OFFICIAL_SITE = 'https://www.smallai.asia';
export const OFFICIAL_DOMAIN = 'https://www.smallai.asia';

export const OFFICIAL_CLOUD_URL = OFFICIAL_SITE;

// OFFICIAL_DOMAIN is a full URL, so compare against its hostname rather than the raw value
const OFFICIAL_HOSTNAME = new URL(OFFICIAL_DOMAIN).hostname;

export const isOfficialCloudServer = (url?: string): boolean => {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return hostname === OFFICIAL_HOSTNAME || hostname.endsWith(`.${OFFICIAL_HOSTNAME}`);
  } catch {
    return false;
  }
};

export const OFFICIAL_DEVICE_GATEWAY_URL = 'https://device-gateway.smai.ai';
export const OFFICIAL_AGENT_GATEWAY_URL = 'https://agent-gateway.smai.ai';

export const OG_URL = '/og/og.webp?v=1';

export const LobeHubPath = {
  webapi: {
    modelConfig: '/webapi/lobehub-model-config',
  },
} as const;

export const GITHUB = 'https://www.smallai.asia';
export const GITHUB_ISSUES = 'https://www.smallai.asia';
export const CHANGELOG = 'https://www.smallai.asia';

export const DOCUMENTS = 'https://docs.smai.ai/docs/smai-app';
export const USAGE_DOCUMENTS = 'https://docs.smai.ai';
export const SELF_HOSTING_DOCUMENTS = 'https://docs.smai.ai';
export const DATABASE_SELF_HOSTING_URL = 'https://docs.smai.ai';

// use this for the link
export const DOCUMENTS_REFER_URL = 'https://docs.smai.ai';

export const WIKI_PLUGIN_GUIDE = 'https://docs.smai.ai';
export const MANUAL_UPGRADE_URL = 'https://www.smallai.asia/download';

export const BLOG = 'https://docs.smai.ai';

export const ABOUT = OFFICIAL_SITE;
export const FEEDBACK = 'https://docs.smai.ai';
export const PRIVACY_URL = 'https://www.smallai.asia';
export const TERMS_URL = 'https://www.smallai.asia';

export const PLUGINS_INDEX_URL = 'https://chat-plugins.lobehub.com';

export const OPS_ASSETS_BASE_URL = 'https://chat-cloud.lobeobjects.space/dc/ops-assets';

export const MORE_MODEL_PROVIDER_REQUEST_URL = 'https://www.smallai.asia';

export const MORE_FILE_PREVIEW_REQUEST_URL = 'https://www.smallai.asia';

export const AGENTS_INDEX_GITHUB = 'https://www.smallaia.sia';
export const AGENTS_INDEX_GITHUB_ISSUE = 'https://www.smallaia.sia';
export const AGENTS_OFFICIAL_URL = 'https://www.smallai.asia/agent';
export const WORKSPACE_OFFICIAL_URL = 'https://www.smallai.asia/workspace';

export const AGENT_CHAT_URL = (agentId: string, mobile?: boolean) => {
  if (mobile) return `/agent/${agentId}`;
  return `/agent/${agentId}`;
};

export const AGENT_CHAT_TOPIC_URL = (agentId: string, topicId: string, mobile?: boolean) => {
  if (mobile) return urlJoin('/agent', agentId, topicId);
  return urlJoin('/agent', agentId, topicId);
};

export const AGENT_CHAT_TOPIC_PAGE_URL = (agentId: string, topicId: string, mobile?: boolean) => {
  if (mobile) return urlJoin('/agent', agentId, topicId, 'page');
  return urlJoin('/agent', agentId, topicId, 'page');
};

/**
 * Visitors' conversations with the shared Agent, opened from its Share settings. Lands on the
 * newest visitor topic, with the visitors listed in the sidebar.
 */
export const AGENT_SHARE_VISITORS_URL = (agentId: string) => urlJoin('/agent', agentId, 'visitor');

/** A share visitor's run topic, opened read-only by the shared Agent's owner. */
export const AGENT_SHARE_VISITOR_TOPIC_URL = (agentId: string, topicId: string) =>
  urlJoin('/agent', agentId, 'visitor', topicId);

/**
 * A topic opened on its own, beside the Home sidebar (e.g. from Recent). The page resolves the
 * topic's agent; a group topic redirects to its group chat.
 */
export const TOPIC_URL = (topicId: string) => urlJoin('/topic', topicId);

/**
 * The agent a standalone topic page belongs to, carried in its query until the topic's own row
 * says so: a new conversation started from Home has no topic yet, and the first send's topic
 * switch keeps it so the page never waits on the topic detail to know its agent.
 */
export const TOPIC_AGENT_QUERY = 'agent';

/** A new conversation beside the Home sidebar, before its first send creates the topic. */
export const TOPIC_DRAFT_URL = (agentId: string) =>
  `/topic?${TOPIC_AGENT_QUERY}=${encodeURIComponent(agentId)}`;

export const AGENT_PROFILE_URL = (agentId: string) => `/agent/${agentId}/profile`;

export const GROUP_CHAT_URL = (groupId: string) => `/group/${groupId}`;

export const GROUP_CHAT_TOPIC_URL = (groupId: string, topicId: string) =>
  urlJoin('/group', groupId, topicId);

/**
 * A Channel page. A thread link opens the thread as the page (`/threads/:threadId`); opening one
 * from a message instead shows it beside the Channel (`?thread=`). A project's Channel opens
 * inside the project so its sidebar stays in place.
 */
export const CHANNEL_URL = (
  channelId: string,
  threadId?: string | null,
  projectId?: string | null,
) => {
  const path = projectId ? `/project/${projectId}/channels/${channelId}` : `/channels/${channelId}`;
  return threadId ? `${path}/threads/${encodeURIComponent(threadId)}` : path;
};

export const LIBRARY_URL = (id: string) => urlJoin('/resource/library', id);

// Fixed product imagery is mirrored to the static origin; /app-images belongs to the App.
export const imageUrl = (filename: string) => `/static/app-images/${filename}`;

export const LOBE_URL_IMPORT_NAME = 'settings';

export const RELEASES_URL = urlJoin(GITHUB, 'releases');

export const mailTo = (email: string) => `mailto:${email}`;

export const AES_GCM_URL = 'https://datatracker.ietf.org/doc/html/draft-ietf-avt-srtp-aes-gcm-01';
export const BASE_PROVIDER_DOC_URL = 'https://api.smai.ai';
export const CHANGELOG_URL = 'https://api.smai.ai';

export const DOWNLOAD_URL = {
  android: 'https://www.smallai.asia/download',
  default: 'https://www.smallai.asia/download',
  mobile: 'https://www.smallai.asia/download',
  ios: 'https://www.smallai.asia/download',
} as const;

export const channelDocUrl = (platform: string) => urlJoin(USAGE_DOCUMENTS, 'channels', platform);

export const discoverUrl = (type: string, identifier: string) =>
  urlJoin(OFFICIAL_SITE, 'discover', type, identifier);
