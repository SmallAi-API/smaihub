import type { BusinessEdgeConfigData } from '@lobechat/business-config/server';

/**
 * Billboard 单条 item 的可本地化字段。
 * cover / linkUrl / 顺序 / 时间窗口不翻译。
 */
export interface BillboardItemLocaleFields {
  description?: string;
  linkLabel?: string;
  title?: string;
}

/**
 * Billboard 轮播项（Home sidebar 左下角运营卡片的单条内容）
 */
export interface BillboardItem {
  /**
   * In-app action enum configured on the platform. When set to a value the app
   * recognizes, the CTA runs the corresponding in-app logic instead of opening
   * `linkUrl`. Allowed values (defined app-side in `src/features/Billboard/actions.ts`):
   * `openChangelog` (open the changelog modal), `openFeedback` (open the feedback modal),
   * `resetOnboarding` (reset onboarding and re-enter the flow; only resolved
   * on official cloud — desktop must be synced to official cloud, web must be
   * served from the official origin — otherwise the CTA falls back to `linkUrl`).
   * Unrecognized values are ignored by the client and fall back to `linkUrl`.
   */
  action?: string | null;
  cover?: string | null;
  description: string;
  /**
   * 每个 locale 的覆盖文案。缺失时回退到默认字段（title / description / linkLabel）。
   * key 采用 LobeHub locale code（如 `zh-CN`、`en-US`、`ja-JP`）。
   */
  i18n?: Record<string, BillboardItemLocaleFields>;
  id: number;
  linkLabel?: string | null;
  linkUrl?: string | null;
  title: string;
}

/**
 * Billboard 级别的可本地化字段（当前仅 title）。
 */
export interface BillboardLocaleFields {
  title?: string;
}

/**
 * Billboard set（一组 items 在前端轮播）。
 * 在 Sprint-style 模型下，每个 env 最多 1 个 set；
 * 实际展示还受 startAt / endAt 时间窗口约束。
 */
export interface BillboardSet {
  /** ISO timestamp — 时间窗口结束，到点后 LobeHub 不再展示 */
  endAt: string;
  /**
   * 按 locale 覆盖 billboard 级别的文案（当前仅 title，用于 ? 菜单）。
   */
  i18n?: Record<string, BillboardLocaleFields>;
  id: number;
  items: BillboardItem[];
  /** 唯一标识符 */
  slug: string;
  /** ISO timestamp — 时间窗口开始，未到时 LobeHub 不展示 */
  startAt: string;
  /** 用于 ? 菜单展示 */
  title: string;
}

/**
 * Edge Config 中存放的 Billboard 纯内容。Sprint-style 每个 env 只有 1 条或 null。
 */
export type BillboardSnapshot = BillboardSet | null;

/**
 * Addresses that connectors identify LobeHub with to external authorization
 * servers, in place of the ones at `APP_URL`. Every address is public HTTPS.
 *
 * NOTICE: set `enabled` to `false` to go back, and keep the item: connectors
 * that started with these addresses keep using them, and are only recognized
 * by what is stored here.
 */
export interface ConnectorOAuthIdentityConfig {
  /**
   * The callback page of this deployment, `<origin>/oauth/connector/callback`,
   * where `redirectUri` passes the browser on to with its query unchanged.
   */
  callbackUrl: string;
  /**
   * Serves the Client ID Metadata Document: its `client_id` is this URL, and its
   * `redirect_uris` has `redirectUri`.
   */
  clientMetadataUrl: string;
  /** Whether connectors created from now on use these addresses. */
  enabled: boolean;
  redirectUri: string;
}

/**
 * The issuer that new OAuth apps use in place of `<APP_URL>/oidc`: their owners
 * are shown it, and the OIDC service refuses them at the other one. Apps created
 * before `since` can use either, and are still shown `<APP_URL>/oidc`. Set `since`
 * to the current time whenever this is switched on again: the apps created while
 * it was off were shown the old one.
 */
export interface OAuthAppIssuerConfig {
  enabled: boolean;
  /** Its endpoints are at the paths of `/oidc` without that prefix, such as `<issuer>/token`. */
  issuer: string;
  /** ISO timestamp */
  since: string;
}

/**
 * EdgeConfig complete configuration type
 */
export interface EdgeConfigData extends BusinessEdgeConfigData {
  /**
   * Assistant blacklist
   */
  assistant_blacklist?: string[];
  /**
   * Assistant whitelist
   */
  assistant_whitelist?: string[];

  /**
   * 各部署环境从自己的内部 Redis 读取 billboards 公告快照。
   */
  billboards?: BillboardSnapshot;

  /**
   * The OAuth identity of new connectors; without it they use the one at `APP_URL`.
   */
  connector_oauth_identity?: ConnectorOAuthIdentityConfig | null;

  /**
   * The issuer shown to owners of new OAuth apps; without it they see the one at `APP_URL`.
   */
  oauth_app_issuer?: OAuthAppIssuerConfig | null;
}

export type EdgeConfigKeys = keyof EdgeConfigData;
