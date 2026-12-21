import type { Logger } from "pino";
import { logger as defaultLogger } from "../lib/logger.js";
import {
  decryptToken,
  encryptToken,
  type EncryptedTokenRecord,
  type TokenVaultConfig,
} from "./token-vault.js";

export const DEFAULT_META_GRAPH_BASE = "https://graph.facebook.com/v21.0";
export const DEFAULT_LINKEDIN_TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
export const DEFAULT_ROTATION_WINDOW_DAYS = 15;
export const DEFAULT_META_TOKEN_LIFETIME_SECONDS = 60 * 24 * 60 * 60;

export type RotatablePlatform = "FACEBOOK" | "INSTAGRAM" | "LINKEDIN" | "X" | "TELEGRAM";

export interface SocialAccountRotationRecord extends EncryptedTokenRecord {
  id: string;
  org_id: string;
  brand_id: string;
  platform: RotatablePlatform;
  external_account_id: string;
  account_name: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "PAUSED" | "NEEDS_REAUTH";
  token_expires_at: string | null;
  last_rotated_at: string | null;
  /** Optional encrypted refresh token envelope (used for LinkedIn OAuth refresh flow). */
  encrypted_refresh_token?: EncryptedTokenRecord | null;
}

export interface TokenRotationRepository {
  /** Scan `social_accounts` where `status = 'ACTIVE'` and `token_expires_at < NOW() + INTERVAL '15 days'`. */
  listExpiringAccounts(cutoffIso: string): Promise<SocialAccountRotationRecord[]>;
  updateRotatedToken(params: {
    accountId: string;
    orgId: string;
    envelope: EncryptedTokenRecord;
    tokenExpiresAtIso: string;
    lastRotatedAtIso: string;
  }): Promise<void>;
  markNeedsReauth(params: {
    accountId: string;
    orgId: string;
    reason: string;
    flaggedAtIso: string;
  }): Promise<void>;
  pauseAccountPublishing(params: {
    accountId: string;
    orgId: string;
    brandId: string;
    platform: RotatablePlatform;
  }): Promise<void>;
}

export interface TokenRotationAlertPayload {
  severity: "HIGH";
  accountId: string;
  orgId: string;
  brandId: string;
  platform: RotatablePlatform;
  accountName: string;
  reason: string;
  reauthUrl: string;
  message: string;
}

export interface TokenRotationDeps {
  repo: TokenRotationRepository;
  vaultConfig?: TokenVaultConfig;
  metaAppId?: string;
  metaAppSecret?: string;
  metaGraphBase?: string;
  linkedInClientId?: string;
  linkedInClientSecret?: string;
  linkedInTokenUrl?: string;
  dashboardBaseUrl?: string;
  rotationWindowDays?: number;
  fetchFn?: typeof fetch;
  onTelegramAlert?: (alert: TokenRotationAlertPayload) => Promise<void> | void;
  log?: Logger;
  nowMsFn?: () => number;
}

export interface AccountRotationOutcome {
  accountId: string;
  platform: RotatablePlatform;
  status: "ROTATED" | "REENCRYPTED_PREV_KEY" | "SKIPPED" | "NEEDS_REAUTH";
  tokenExpiresAtIso?: string;
  error?: string;
}

export interface TokenRotationRunSummary {
  scanned: number;
  rotated: number;
  reencryptedOnly: number;
  needsReauth: number;
  skipped: number;
  outcomes: AccountRotationOutcome[];
}

interface MetaExchangeResponse {
  access_token?: string;
  expires_in?: number;
  error?: { message?: string; code?: number; error_subcode?: number };
}

interface MetaDebugTokenResponse {
  data?: {
    is_valid?: boolean;
    expires_at?: number;
    error?: { message?: string; code?: number; subcode?: number };
  };
  error?: { message?: string; code?: number };
}

interface LinkedInRefreshResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

async function exchangeMetaLongLivedToken(params: {
  graphBase: string;
  appId: string;
  appSecret: string;
  currentToken: string;
  fetchFn: typeof fetch;
}): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const query = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: params.appId,
    client_secret: params.appSecret,
    fb_exchange_token: params.currentToken,
  });
  const res = await params.fetchFn(`${params.graphBase}/oauth/access_token?${query.toString()}`, {
    method: "GET",
  });
  const data = (await res.json()) as MetaExchangeResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Meta fb_exchange_token failed (${res.status}) code=${data.error?.code ?? "unknown"}: ${data.error?.message ?? "missing access_token"}`,
    );
  }
  return {
    accessToken: data.access_token,
    expiresInSeconds: data.expires_in ?? DEFAULT_META_TOKEN_LIFETIME_SECONDS,
  };
}

async function verifyMetaDebugToken(params: {
  graphBase: string;
  appId: string;
  appSecret: string;
  tokenToVerify: string;
  fetchFn: typeof fetch;
}): Promise<{ isValid: boolean; expiresAtUnix: number | null }> {
  const appAccessToken = `${params.appId}|${params.appSecret}`;
  const query = new URLSearchParams({
    input_token: params.tokenToVerify,
    access_token: appAccessToken,
  });
  const res = await params.fetchFn(`${params.graphBase}/debug_token?${query.toString()}`, {
    method: "GET",
  });
  const data = (await res.json()) as MetaDebugTokenResponse;
  if (!res.ok || data.error) {
    throw new Error(
      `Meta /debug_token failed (${res.status}): ${data.error?.message ?? "request failed"}`,
    );
  }
  if (!data.data?.is_valid) {
    const reason = data.data?.error?.message ?? "token reported invalid";
    throw new Error(`Meta /debug_token validation failed: ${reason}`);
  }
  return {
    isValid: true,
    expiresAtUnix: typeof data.data.expires_at === "number" ? data.data.expires_at : null,
  };
}

async function refreshLinkedInAccessToken(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchFn: typeof fetch;
}): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
  });
  const res = await params.fetchFn(params.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await res.json()) as LinkedInRefreshResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(
      `LinkedIn token refresh failed (${res.status}): ${data.error_description ?? data.error ?? "missing access_token"}`,
    );
  }
  return {
    accessToken: data.access_token,
    expiresInSeconds: data.expires_in ?? DEFAULT_META_TOKEN_LIFETIME_SECONDS,
  };
}

function buildReauthAlert(params: {
  account: SocialAccountRotationRecord;
  reason: string;
  dashboardBaseUrl: string;
}): TokenRotationAlertPayload {
  const base = params.dashboardBaseUrl.replace(/\/+$/, "");
  const reauthUrl = `${base}/app/system?reauth=${encodeURIComponent(params.account.id)}`;
  return {
    severity: "HIGH",
    accountId: params.account.id,
    orgId: params.account.org_id,
    brandId: params.account.brand_id,
    platform: params.account.platform,
    accountName: params.account.account_name,
    reason: params.reason,
    reauthUrl,
    message:
      `🚨 OAuth Token Rotation Failed (${params.account.platform})\n` +
      `Account: ${params.account.account_name}\n` +
      `Status: NEEDS_REAUTH (publishing paused)\n` +
      `Reason: ${params.reason}\n` +
      `Re-auth: ${reauthUrl}`,
  };
}

/**
 * Daily 45-day OAuth token rotation worker (triggered by BullMQ repeatable cron + `pg_cron`).
 * Scans active accounts expiring within `15` days, refreshes Meta/LinkedIn tokens, re-encrypts
 * with a fresh random 12-byte IV, verifies Meta health via `/debug_token`, and safely escalates
 * any failure to `NEEDS_REAUTH` + paused publishing + high-priority Telegram alert.
 */
export async function runTokenRotationSweep(
  deps: TokenRotationDeps,
): Promise<TokenRotationRunSummary> {
  const nowMs = (deps.nowMsFn ?? Date.now)();
  const windowDays = deps.rotationWindowDays ?? DEFAULT_ROTATION_WINDOW_DAYS;
  const cutoffIso = new Date(nowMs + windowDays * 24 * 60 * 60 * 1000).toISOString();
  const graphBase = (deps.metaGraphBase ?? DEFAULT_META_GRAPH_BASE).replace(/\/+$/, "");
  const linkedInTokenUrl = deps.linkedInTokenUrl ?? DEFAULT_LINKEDIN_TOKEN_URL;
  const dashboardBaseUrl =
    deps.dashboardBaseUrl ?? process.env["NEXT_PUBLIC_APP_URL"] ?? "http://localhost:3000";
  const fetchFn = deps.fetchFn ?? fetch;
  const log = deps.log ?? defaultLogger;
  const vaultConfig = deps.vaultConfig ?? {};

  const accounts = await deps.repo.listExpiringAccounts(cutoffIso);
  const outcomes: AccountRotationOutcome[] = [];
  let rotated = 0;
  let reencryptedOnly = 0;
  let needsReauth = 0;
  let skipped = 0;

  for (const account of accounts) {
    if (account.status !== "ACTIVE") {
      skipped += 1;
      outcomes.push({
        accountId: account.id,
        platform: account.platform,
        status: "SKIPPED",
      });
      continue;
    }

    try {
      const decrypted = decryptToken(account, vaultConfig);
      const nowIso = new Date((deps.nowMsFn ?? Date.now)()).toISOString();

      if (account.platform === "FACEBOOK" || account.platform === "INSTAGRAM") {
        const appId = deps.metaAppId ?? process.env["META_APP_ID"] ?? "";
        const appSecret = deps.metaAppSecret ?? process.env["META_APP_SECRET"] ?? "";
        if (!appId || !appSecret) {
          throw new Error("META_APP_ID and META_APP_SECRET are required for Meta token rotation");
        }

        const exchanged = await exchangeMetaLongLivedToken({
          graphBase,
          appId,
          appSecret,
          currentToken: decrypted.plaintext,
          fetchFn,
        });

        const debugCheck = await verifyMetaDebugToken({
          graphBase,
          appId,
          appSecret,
          tokenToVerify: exchanged.accessToken,
          fetchFn,
        });

        const nextExpiresAtMs =
          debugCheck.expiresAtUnix && debugCheck.expiresAtUnix > 0
            ? debugCheck.expiresAtUnix * 1000
            : nowMs + exchanged.expiresInSeconds * 1000;
        const tokenExpiresAtIso = new Date(nextExpiresAtMs).toISOString();

        const freshEnvelope = encryptToken(exchanged.accessToken, vaultConfig);
        await deps.repo.updateRotatedToken({
          accountId: account.id,
          orgId: account.org_id,
          envelope: freshEnvelope,
          tokenExpiresAtIso,
          lastRotatedAtIso: nowIso,
        });

        rotated += 1;
        log.info(
          {
            event: "oauth_token_rotated",
            account_id: account.id,
            org_id: account.org_id,
            platform: account.platform,
            token_expires_at: tokenExpiresAtIso,
            rotated_from_prev_key: decrypted.usedPreviousKey,
          },
          "Rotated Meta OAuth token and verified via /debug_token",
        );
        outcomes.push({
          accountId: account.id,
          platform: account.platform,
          status: "ROTATED",
          tokenExpiresAtIso,
        });
      } else if (account.platform === "LINKEDIN") {
        const clientId = deps.linkedInClientId ?? process.env["LINKEDIN_CLIENT_ID"] ?? "";
        const clientSecret =
          deps.linkedInClientSecret ?? process.env["LINKEDIN_CLIENT_SECRET"] ?? "";
        if (!clientId || !clientSecret) {
          throw new Error(
            "LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET are required for LinkedIn token rotation",
          );
        }
        const refreshToken = account.encrypted_refresh_token
          ? decryptToken(account.encrypted_refresh_token, vaultConfig).plaintext
          : decrypted.plaintext;

        const refreshed = await refreshLinkedInAccessToken({
          tokenUrl: linkedInTokenUrl,
          clientId,
          clientSecret,
          refreshToken,
          fetchFn,
        });

        const tokenExpiresAtIso = new Date(nowMs + refreshed.expiresInSeconds * 1000).toISOString();
        const freshEnvelope = encryptToken(refreshed.accessToken, vaultConfig);
        await deps.repo.updateRotatedToken({
          accountId: account.id,
          orgId: account.org_id,
          envelope: freshEnvelope,
          tokenExpiresAtIso,
          lastRotatedAtIso: nowIso,
        });

        rotated += 1;
        log.info(
          {
            event: "oauth_token_rotated",
            account_id: account.id,
            org_id: account.org_id,
            platform: account.platform,
            token_expires_at: tokenExpiresAtIso,
          },
          "Rotated LinkedIn OAuth token",
        );
        outcomes.push({
          accountId: account.id,
          platform: account.platform,
          status: "ROTATED",
          tokenExpiresAtIso,
        });
      } else if (decrypted.usedPreviousKey) {
        const freshEnvelope = encryptToken(decrypted.plaintext, vaultConfig);
        const tokenExpiresAtIso =
          account.token_expires_at ?? new Date(nowMs + 365 * 24 * 60 * 60 * 1000).toISOString();
        await deps.repo.updateRotatedToken({
          accountId: account.id,
          orgId: account.org_id,
          envelope: freshEnvelope,
          tokenExpiresAtIso,
          lastRotatedAtIso: nowIso,
        });
        reencryptedOnly += 1;
        log.info(
          {
            event: "oauth_token_reencrypted",
            account_id: account.id,
            org_id: account.org_id,
            platform: account.platform,
          },
          "Re-encrypted static token with current master key",
        );
        outcomes.push({
          accountId: account.id,
          platform: account.platform,
          status: "REENCRYPTED_PREV_KEY",
          tokenExpiresAtIso,
        });
      } else {
        skipped += 1;
        outcomes.push({
          accountId: account.id,
          platform: account.platform,
          status: "SKIPPED",
        });
      }
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : "Unknown rotation failure";
      const flaggedAtIso = new Date((deps.nowMsFn ?? Date.now)()).toISOString();

      await deps.repo.markNeedsReauth({
        accountId: account.id,
        orgId: account.org_id,
        reason,
        flaggedAtIso,
      });
      await deps.repo.pauseAccountPublishing({
        accountId: account.id,
        orgId: account.org_id,
        brandId: account.brand_id,
        platform: account.platform,
      });

      const alert = buildReauthAlert({ account, reason, dashboardBaseUrl });
      await deps.onTelegramAlert?.(alert);

      log.error(
        {
          event: "oauth_token_rotation_failed",
          account_id: account.id,
          org_id: account.org_id,
          platform: account.platform,
          reason,
        },
        "OAuth token rotation failed; account moved to NEEDS_REAUTH and publishing paused",
      );

      needsReauth += 1;
      outcomes.push({
        accountId: account.id,
        platform: account.platform,
        status: "NEEDS_REAUTH",
        error: reason,
      });
    }
  }

  return {
    scanned: accounts.length,
    rotated,
    reencryptedOnly,
    needsReauth,
    skipped,
    outcomes,
  };
}
