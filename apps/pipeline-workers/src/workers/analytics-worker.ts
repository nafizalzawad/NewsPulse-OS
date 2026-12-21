import type { Logger } from "pino";
import { logger as defaultLogger } from "../lib/logger.js";
import type { HarvestAnalyticsPayload } from "../queues/registry.js";
import {
  decryptToken,
  type EncryptedTokenRecord,
  type TokenVaultConfig,
} from "../security/token-vault.js";
import {
  DEFAULT_LINKEDIN_API_BASE,
  resolveLinkedInVersion,
} from "../publishers/linkedin-publisher.js";

export const DEFAULT_ANALYTICS_META_GRAPH_BASE = "https://graph.facebook.com/v21.0";
export const DEFAULT_TELEGRAM_STATS_API_BASE = "https://api.telegram.org";

export type AnalyticsSnapshotStatus = "CAPTURED" | "POST_DELETED" | "UNAVAILABLE";
export type AnalyticsPlatform = "FACEBOOK" | "INSTAGRAM" | "LINKEDIN" | "TELEGRAM" | "X";

export interface RawPostMetrics {
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  snapshotStatus: AnalyticsSnapshotStatus;
}

export interface AnalyticsSnapshotRecord extends RawPostMetrics {
  org_id: string;
  publish_job_id: string;
  snapshot_window: "2H" | "24H" | "48H";
  engagement_rate: number;
  captured_at: string;
}

/**
 * Strictly telemetry-only patch for `public.ad_delivery_ledger`, matching
 * Migration 0003 `enforce_ad_delivery_ledger_immutability()` trigger allowlist.
 */
export interface LedgerTelemetryUpdate {
  reach_24h?: number;
  impressions_48h?: number;
  engagement_48h?: number;
}

export interface AnalyticsPublishTarget {
  publish_job_id: string;
  org_id: string;
  brand_id: string;
  generated_post_id: string;
  platform: AnalyticsPlatform;
  external_post_id: string;
  external_account_id: string;
  token_envelope: EncryptedTokenRecord;
}

export interface AnalyticsRepository {
  getPublishTarget(publishJobId: string, orgId: string): Promise<AnalyticsPublishTarget | null>;
  upsertPostAnalytics(record: AnalyticsSnapshotRecord): Promise<void>;
  /**
   * Update ONLY allowed telemetry columns on matching `ad_delivery_ledger` rows
   * (`reach_24h` for 24H; `impressions_48h` + `engagement_48h` for 48H).
   */
  updateLedgerTelemetry(params: {
    orgId: string;
    publishJobId: string;
    patch: LedgerTelemetryUpdate;
  }): Promise<void>;
}

export interface HarvestAnalyticsDeps {
  repo: AnalyticsRepository;
  vaultConfig?: TokenVaultConfig;
  metaGraphBase?: string;
  linkedInApiBase?: string;
  linkedInVersion?: string;
  telegramApiBase?: string;
  fetchFn?: typeof fetch;
  log?: Logger;
  nowMsFn?: () => number;
}

export interface HarvestAnalyticsOutcome {
  publishJobId: string;
  snapshotWindow: "2H" | "24H" | "48H";
  snapshotStatus: AnalyticsSnapshotStatus;
  metrics: RawPostMetrics;
  engagementRate: number;
  ledgerUpdated: boolean;
  ledgerPatch: LedgerTelemetryUpdate | null;
}

class PostDeletedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PostDeletedError";
  }
}

interface MetaInsightItem {
  name?: string;
  values?: Array<{ value?: number | Record<string, number> }>;
  total_value?: { value?: number };
}

interface MetaInsightsResponse {
  data?: MetaInsightItem[];
  error?: { message?: string; code?: number; error_subcode?: number };
}

interface MetaObjectSummaryResponse {
  shares?: { count?: number };
  comments?: { summary?: { total_count?: number } };
  error?: { message?: string; code?: number; error_subcode?: number };
}

interface LinkedInShareStatsResponse {
  elements?: Array<{
    totalShareStatistics?: {
      impressionCount?: number;
      uniqueImpressionsCount?: number;
      likeCount?: number;
      commentCount?: number;
      shareCount?: number;
    };
  }>;
  message?: string;
}

interface TelegramStatsResponse {
  ok?: boolean;
  result?: {
    views?: number;
    forwards?: number;
    reactions?: number;
  };
  error_code?: number;
  description?: string;
}

function toNonNegativeInt(val: unknown): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) return 0;
  return Math.round(val);
}

function sumReactionsObject(val: unknown): number {
  if (typeof val === "number") return toNonNegativeInt(val);
  if (!val || typeof val !== "object") return 0;
  let total = 0;
  for (const entry of Object.values(val as Record<string, unknown>)) {
    total += toNonNegativeInt(entry);
  }
  return total;
}

function readMetricNumber(item: MetaInsightItem | undefined): number {
  if (!item) return 0;
  if (typeof item.total_value?.value === "number") {
    return toNonNegativeInt(item.total_value.value);
  }
  const firstVal = item.values?.[0]?.value;
  if (typeof firstVal === "number") {
    return toNonNegativeInt(firstVal);
  }
  return sumReactionsObject(firstVal);
}

/**
 * Matches SQL formula: `(likes + comments + shares + saves) / NULLIF(reach, 0)`
 * Rounded to 4 decimals and clamped to `99.9999` to satisfy Postgres `NUMERIC(6,4)`.
 */
export function computeEngagementRate(metrics: {
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}): number {
  if (metrics.reach <= 0) return 0;
  const totalEngagement = metrics.likes + metrics.comments + metrics.shares + metrics.saves;
  const raw = totalEngagement / metrics.reach;
  const clamped = Math.min(99.9999, Math.max(0, raw));
  return Number(clamped.toFixed(4));
}

function isMetaPostDeleted(status: number, err?: MetaInsightsResponse["error"]): boolean {
  if (status === 404) return true;
  if (!err) return false;
  if (err.code === 100 && err.error_subcode === 33) return true;
  if (
    err.code === 100 &&
    /does not exist|cannot be loaded|unsupported get request/i.test(err.message ?? "")
  ) {
    return true;
  }
  if (err.code === 803) return true;
  return false;
}

function isInvalidImpressionsMetricError(err?: MetaInsightsResponse["error"]): boolean {
  if (!err || err.code !== 100) return false;
  return (
    /impressions/i.test(err.message ?? "") && /metric|invalid|deprecated/i.test(err.message ?? "")
  );
}

async function fetchInstagramInsights(params: {
  graphBase: string;
  mediaId: string;
  accessToken: string;
  fetchFn: typeof fetch;
}): Promise<RawPostMetrics> {
  const callInsights = async (metricsList: string) => {
    const url = `${params.graphBase}/${encodeURIComponent(params.mediaId)}/insights?metric=${metricsList}&access_token=${encodeURIComponent(params.accessToken)}`;
    const res = await params.fetchFn(url, { method: "GET" });
    const data = (await res.json()) as MetaInsightsResponse;
    return { res, data };
  };

  let { res, data } = await callInsights("reach,impressions,saved,shares,likes,comments");

  // Handle Meta's evolving `views` vs deprecated `impressions` metric seamlessly.
  if ((!res.ok || data.error) && isInvalidImpressionsMetricError(data.error)) {
    ({ res, data } = await callInsights("reach,views,saved,shares,likes,comments"));
  }

  if (isMetaPostDeleted(res.status, data.error)) {
    throw new PostDeletedError(
      `Instagram media ${params.mediaId} deleted or unavailable (status=${res.status}, code=${data.error?.code ?? "none"})`,
    );
  }
  if (!res.ok || data.error) {
    throw new Error(
      `Instagram insights failed (${res.status}) code=${data.error?.code ?? "unknown"}: ${data.error?.message ?? "request failed"}`,
    );
  }

  const byName = new Map<string, MetaInsightItem>();
  for (const item of data.data ?? []) {
    if (item.name) byName.set(item.name, item);
  }

  return {
    reach: readMetricNumber(byName.get("reach")),
    impressions: readMetricNumber(byName.get("impressions") ?? byName.get("views")),
    likes: readMetricNumber(byName.get("likes")),
    comments: readMetricNumber(byName.get("comments")),
    shares: readMetricNumber(byName.get("shares")),
    saves: readMetricNumber(byName.get("saved")),
    snapshotStatus: "CAPTURED",
  };
}

async function fetchFacebookInsights(params: {
  graphBase: string;
  postId: string;
  accessToken: string;
  fetchFn: typeof fetch;
}): Promise<RawPostMetrics> {
  const insightsUrl =
    `${params.graphBase}/${encodeURIComponent(params.postId)}/insights` +
    `?metric=post_impressions_unique,post_impressions,post_reactions_by_type_total` +
    `&access_token=${encodeURIComponent(params.accessToken)}`;
  const insightsRes = await params.fetchFn(insightsUrl, { method: "GET" });
  const insightsData = (await insightsRes.json()) as MetaInsightsResponse;

  if (isMetaPostDeleted(insightsRes.status, insightsData.error)) {
    throw new PostDeletedError(
      `Facebook post ${params.postId} deleted or unavailable (status=${insightsRes.status}, code=${insightsData.error?.code ?? "none"})`,
    );
  }
  if (!insightsRes.ok || insightsData.error) {
    throw new Error(
      `Facebook insights failed (${insightsRes.status}) code=${insightsData.error?.code ?? "unknown"}: ${insightsData.error?.message ?? "request failed"}`,
    );
  }

  const byName = new Map<string, MetaInsightItem>();
  for (const item of insightsData.data ?? []) {
    if (item.name) byName.set(item.name, item);
  }

  // Best-effort engagement counts (shares & comments summary).
  let shares = 0;
  let comments = 0;
  try {
    const summaryUrl =
      `${params.graphBase}/${encodeURIComponent(params.postId)}` +
      `?fields=shares,comments.summary(true)&access_token=${encodeURIComponent(params.accessToken)}`;
    const summaryRes = await params.fetchFn(summaryUrl, { method: "GET" });
    if (summaryRes.ok) {
      const summaryData = (await summaryRes.json()) as MetaObjectSummaryResponse;
      shares = toNonNegativeInt(summaryData.shares?.count);
      comments = toNonNegativeInt(summaryData.comments?.summary?.total_count);
    }
  } catch {
    // Keep insights captured even if secondary summary endpoint is temporarily unavailable.
  }

  return {
    reach: readMetricNumber(byName.get("post_impressions_unique")),
    impressions: readMetricNumber(byName.get("post_impressions")),
    likes: readMetricNumber(byName.get("post_reactions_by_type_total")),
    comments,
    shares,
    saves: 0,
    snapshotStatus: "CAPTURED",
  };
}

async function fetchLinkedInShareStats(params: {
  apiBase: string;
  linkedInVersion: string;
  organizationId: string;
  shareUrn: string;
  accessToken: string;
  fetchFn: typeof fetch;
}): Promise<RawPostMetrics> {
  const orgUrn = params.organizationId.startsWith("urn:li:organization:")
    ? params.organizationId
    : `urn:li:organization:${params.organizationId}`;
  const isUgc = params.shareUrn.includes(":ugcPost:");
  const paramKey = isUgc ? "ugcPosts[0]" : "shares[0]";
  const url =
    `${params.apiBase}/rest/organizationalEntityShareStatistics` +
    `?q=organizationalEntity&organizationalEntity=${encodeURIComponent(orgUrn)}` +
    `&${paramKey}=${encodeURIComponent(params.shareUrn)}`;

  const res = await params.fetchFn(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "LinkedIn-Version": params.linkedInVersion,
      "X-Restli-Protocol-Version": "2.0.0",
    },
  });

  if (res.status === 404) {
    throw new PostDeletedError(`LinkedIn post ${params.shareUrn} not found (404)`);
  }
  const data = (await res.json()) as LinkedInShareStatsResponse;
  if (!res.ok) {
    throw new Error(
      `LinkedIn organizationalEntityShareStatistics failed (${res.status}): ${data.message ?? "request failed"}`,
    );
  }

  const stats = data.elements?.[0]?.totalShareStatistics;
  const impressions = toNonNegativeInt(stats?.impressionCount);
  const reach = toNonNegativeInt(stats?.uniqueImpressionsCount ?? stats?.impressionCount);

  return {
    reach,
    impressions,
    likes: toNonNegativeInt(stats?.likeCount),
    comments: toNonNegativeInt(stats?.commentCount),
    shares: toNonNegativeInt(stats?.shareCount),
    saves: 0,
    snapshotStatus: "CAPTURED",
  };
}

async function fetchTelegramChannelStats(params: {
  apiBase: string;
  botToken: string;
  chatId: string;
  messageId: string;
  fetchFn: typeof fetch;
}): Promise<RawPostMetrics> {
  const url = `${params.apiBase}/bot${encodeURIComponent(params.botToken)}/getMessageStats`;
  const res = await params.fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: params.chatId,
      message_id: Number(params.messageId),
    }),
  });

  if (res.status === 404) {
    throw new PostDeletedError(`Telegram message ${params.messageId} not found (404)`);
  }

  const data = (await res.json()) as TelegramStatsResponse;
  if (!res.ok || !data.ok) {
    if (
      data.error_code === 400 &&
      /message.*not found|message to.*not found/i.test(data.description ?? "")
    ) {
      throw new PostDeletedError(`Telegram message ${params.messageId} deleted`);
    }
    // Standard Telegram Bot API may not expose message view counters for all channels.
    return {
      reach: 0,
      impressions: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      snapshotStatus: "UNAVAILABLE",
    };
  }

  const views = toNonNegativeInt(data.result?.views);
  return {
    reach: views,
    impressions: views,
    likes: toNonNegativeInt(data.result?.reactions),
    comments: 0,
    shares: toNonNegativeInt(data.result?.forwards),
    saves: 0,
    snapshotStatus: "CAPTURED",
  };
}

/**
 * Consume a `harvest-analytics` delayed job (`2H`, `24H`, `48H`):
 * 1. Decrypts platform token from `token-vault.ts` (never logged).
 * 2. Fetches platform-native insights (IG with `views`/`impressions` fallback, FB, LinkedIn, Telegram).
 * 3. Upserts `post_analytics` keyed by `(publish_job_id, snapshot_window)`.
 * 4. Updates ONLY telemetry columns on `ad_delivery_ledger` (`reach_24h` on `24H`;
 *    `impressions_48h` + `engagement_48h` on `48H`) to respect Migration 0003 immutability triggers.
 * 5. Records deleted social posts cleanly as `POST_DELETED` without throwing into DLQ loops.
 */
export async function processHarvestAnalyticsJob(
  payload: HarvestAnalyticsPayload,
  deps: HarvestAnalyticsDeps,
): Promise<HarvestAnalyticsOutcome> {
  const target = await deps.repo.getPublishTarget(payload.publish_job_id, payload.org_id);
  if (!target) {
    throw new Error(`Publish target not found for publish_job_id=${payload.publish_job_id}`);
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const log = deps.log ?? defaultLogger;
  const nowIso = new Date((deps.nowMsFn ?? Date.now)()).toISOString();
  const metaGraphBase = (deps.metaGraphBase ?? DEFAULT_ANALYTICS_META_GRAPH_BASE).replace(
    /\/+$/,
    "",
  );
  const linkedInApiBase = (deps.linkedInApiBase ?? DEFAULT_LINKEDIN_API_BASE).replace(/\/+$/, "");
  const telegramApiBase = (deps.telegramApiBase ?? DEFAULT_TELEGRAM_STATS_API_BASE).replace(
    /\/+$/,
    "",
  );

  const decrypted = decryptToken(target.token_envelope, deps.vaultConfig ?? {});
  let metrics: RawPostMetrics;

  try {
    if (target.platform === "INSTAGRAM") {
      metrics = await fetchInstagramInsights({
        graphBase: metaGraphBase,
        mediaId: target.external_post_id,
        accessToken: decrypted.plaintext,
        fetchFn,
      });
    } else if (target.platform === "FACEBOOK") {
      metrics = await fetchFacebookInsights({
        graphBase: metaGraphBase,
        postId: target.external_post_id,
        accessToken: decrypted.plaintext,
        fetchFn,
      });
    } else if (target.platform === "LINKEDIN") {
      const linkedInVersion = resolveLinkedInVersion({
        ...(deps.linkedInVersion !== undefined ? { linkedInVersion: deps.linkedInVersion } : {}),
      });
      metrics = await fetchLinkedInShareStats({
        apiBase: linkedInApiBase,
        linkedInVersion,
        organizationId: target.external_account_id,
        shareUrn: target.external_post_id,
        accessToken: decrypted.plaintext,
        fetchFn,
      });
    } else if (target.platform === "TELEGRAM") {
      metrics = await fetchTelegramChannelStats({
        apiBase: telegramApiBase,
        botToken: decrypted.plaintext,
        chatId: target.external_account_id,
        messageId: target.external_post_id,
        fetchFn,
      });
    } else {
      metrics = {
        reach: 0,
        impressions: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        snapshotStatus: "UNAVAILABLE",
      };
    }
  } catch (err: unknown) {
    if (err instanceof PostDeletedError) {
      metrics = {
        reach: 0,
        impressions: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        snapshotStatus: "POST_DELETED",
      };
      log.warn(
        {
          event: "post_analytics_post_deleted",
          publish_job_id: target.publish_job_id,
          org_id: target.org_id,
          platform: target.platform,
          snapshot_window: payload.snapshot_window,
          reason: err.message,
        },
        "Remote post was deleted; recording POST_DELETED snapshot without retrying",
      );
    } else {
      throw err;
    }
  }

  const engagementRate = computeEngagementRate(metrics);
  await deps.repo.upsertPostAnalytics({
    org_id: target.org_id,
    publish_job_id: target.publish_job_id,
    snapshot_window: payload.snapshot_window,
    ...metrics,
    engagement_rate: engagementRate,
    captured_at: nowIso,
  });

  let ledgerPatch: LedgerTelemetryUpdate | null = null;
  if (metrics.snapshotStatus === "CAPTURED") {
    if (payload.snapshot_window === "24H") {
      ledgerPatch = { reach_24h: metrics.reach };
    } else if (payload.snapshot_window === "48H") {
      const engagement48h = metrics.likes + metrics.comments + metrics.shares + metrics.saves;
      ledgerPatch = {
        impressions_48h: metrics.impressions,
        engagement_48h: engagement48h,
      };
    }
  }

  if (ledgerPatch) {
    await deps.repo.updateLedgerTelemetry({
      orgId: target.org_id,
      publishJobId: target.publish_job_id,
      patch: ledgerPatch,
    });
  }

  return {
    publishJobId: target.publish_job_id,
    snapshotWindow: payload.snapshot_window,
    snapshotStatus: metrics.snapshotStatus,
    metrics,
    engagementRate,
    ledgerUpdated: ledgerPatch !== null,
    ledgerPatch,
  };
}
