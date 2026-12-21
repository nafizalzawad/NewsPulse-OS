import crypto from "node:crypto";
import type { RiskTier } from "@newspulse/shared-contracts";
import { Bot, InlineKeyboard, webhookCallback, type Context } from "grammy";
import type { Logger } from "pino";
import { makeJobId } from "../lib/idempotency.js";
import { logger as defaultLogger } from "../lib/logger.js";
import {
  EMERGENCY_SPONSOR_KILL_PRIORITY,
  type AdHotRerenderPayload,
  type PublishSocialPayload,
} from "../queues/registry.js";

export type CallbackActionCode = "ap" | "sa" | "rj" | "hl";

export type CallbackActionName = "approve" | "strip_ad" | "reject" | "hold_1h";

const ACTION_CODE_TO_NAME: Readonly<Record<CallbackActionCode, CallbackActionName>> = {
  ap: "approve",
  sa: "strip_ad",
  rj: "reject",
  hl: "hold_1h",
};

const ACTION_NAME_TO_CODE: Readonly<Record<CallbackActionName, CallbackActionCode>> = {
  approve: "ap",
  strip_ad: "sa",
  reject: "rj",
  hold_1h: "hl",
};

const HOLD_DURATION_MINUTES = 60;
const TELEGRAM_CALLBACK_MAX_BYTES = 64;
const HMAC_PREFIX_LEN = 12;
const COMPACT_UUID_RE = /^[0-9a-f]{32}$/i;

export interface ApprovalCardData {
  orgId: string;
  postId: string;
  brandId: string;
  brandName: string;
  headline: string;
  riskTier: RiskTier;
  corroborationCount: number;
  factAuditScore: number; // 0..1
  sponsorSafe: boolean;
  activeSponsorName: string | null;
  primaryImageUrl: string;
  platforms: readonly string[];
}

export type ApprovePostResult =
  | {
      status: "APPROVED";
      orgId: string;
      brandId: string;
      platforms: readonly string[];
    }
  | { status: "ALREADY_APPROVED" }
  | { status: "NOT_FOUND" }
  | { status: "INVALID_STATE"; currentStatus: string };

export interface StripAdResult {
  ok: boolean;
  updatedImageUrl?: string;
  headline?: string;
  card?: ApprovalCardData;
}

export interface RejectPostResult {
  status: "REJECTED" | "ALREADY_REJECTED" | "NOT_FOUND";
}

export interface HoldPostResult {
  status: "HELD" | "NOT_FOUND";
  deferredUntilIso: string;
}

export interface PendingTierCounts {
  TIER_3_MANDATORY_HITL: number;
  TIER_2_SOFT_REVIEW: number;
  TIER_1_AUTO: number;
  total: number;
}

export interface SystemQueueDepth {
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}

export interface SystemStatusMetrics {
  queueDepths: Readonly<Record<string, SystemQueueDepth>>;
  rendererHealthy: boolean;
  rendererRssMb: number;
  aiSpendUsd: number;
  aiDailyCapUsd: number;
  firecrawlSpendUsd: number;
  firecrawlDailyCapUsd: number;
  activePrFlights: number;
}

export interface EmergencyPauseSponsorResult {
  advertiserId: string;
  clientName: string;
  pausedFlights: number;
  affectedPendingDrafts: ReadonlyArray<{ orgId: string; draftId: string; correlationId: string }>;
}

export interface TelegramOperatorRepo {
  approvePostIdempotent(postId: string, operatorTelegramId: number): Promise<ApprovePostResult>;
  stripAdAndRerender(postId: string, operatorTelegramId: number): Promise<StripAdResult>;
  rejectPost(postId: string, operatorTelegramId: number, reason: string): Promise<RejectPostResult>;
  holdPost(postId: string, operatorTelegramId: number, minutes: number): Promise<HoldPostResult>;
  getPendingCountsByTier(): Promise<PendingTierCounts>;
}

export interface TelegramQueueProducers {
  publishQueue: {
    add(name: string, data: PublishSocialPayload, opts: { jobId: string }): Promise<unknown>;
  };
  hotRerenderQueue: {
    add(
      name: string,
      data: AdHotRerenderPayload,
      opts: { jobId: string; priority: number },
    ): Promise<unknown>;
  };
  pausePublishGlobal(): Promise<void>;
  resumePublishGlobal(): Promise<void>;
}

export interface TelegramAdOpsAdapter {
  emergencyPauseSponsor(
    clientName: string,
    operatorTelegramId: number,
  ): Promise<EmergencyPauseSponsorResult | null>;
}

export interface TelegramMetricsProvider {
  getSystemStatus(): Promise<SystemStatusMetrics>;
}

export interface OperatorBotDeps {
  botToken: string;
  allowedOperatorIds: readonly number[];
  callbackSecret: string;
  dashboardBaseUrl: string;
  repo: TelegramOperatorRepo;
  queues: TelegramQueueProducers;
  adOps: TelegramAdOpsAdapter;
  metrics: TelegramMetricsProvider;
  logger?: Logger;
  /** Optional botInfo bypass for deterministic unit testing without hitting Telegram API. */
  botInfo?: ConstructorParameters<typeof Bot>[1] extends infer Opts
    ? Opts extends { botInfo?: infer Info }
      ? Info
      : never
    : never;
}

/**
 * Parse comma-separated numeric Telegram user IDs from `ALLOWED_TELEGRAM_OPERATOR_IDS`.
 * Empty or invalid values fail closed (returns empty Set blocking all requests).
 */
export function parseAllowedOperatorIds(raw: string | undefined): number[] {
  if (!raw) return [];
  const ids = new Set<number>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!/^\d+$/.test(trimmed)) continue;
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      ids.add(parsed);
    }
  }
  return Array.from(ids);
}

function compactPostId(postId: string): string {
  return postId.replace(/-/g, "").toLowerCase();
}

function expandPostId(ref: string): string {
  if (COMPACT_UUID_RE.test(ref)) {
    return `${ref.slice(0, 8)}-${ref.slice(8, 12)}-${ref.slice(12, 16)}-${ref.slice(16, 20)}-${ref.slice(20)}`;
  }
  return ref;
}

function computeHmacPrefix(payload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex")
    .slice(0, HMAC_PREFIX_LEN);
}

/**
 * Build an HMAC-SHA256 signed Telegram `callback_data` string guaranteed <= 64 bytes.
 * Format: `<actionCode>:<compactPostId>:<hmac12>`
 */
export function signCallbackData(
  action: CallbackActionName,
  postId: string,
  secret: string,
): string {
  if (!secret || secret.length < 8) {
    throw new Error("callbackSecret must be at least 8 characters for HMAC signing");
  }
  const code = ACTION_NAME_TO_CODE[action];
  const ref = compactPostId(postId);
  const body = `${code}:${ref}`;
  const sig = computeHmacPrefix(body, secret);
  const full = `${body}:${sig}`;
  if (Buffer.byteLength(full, "utf8") > TELEGRAM_CALLBACK_MAX_BYTES) {
    throw new Error(`Callback payload exceeds Telegram 64-byte limit: ${full.length} bytes`);
  }
  return full;
}

/**
 * Constant-time verification of HMAC-SHA256 signed Telegram callback payloads.
 */
export function verifyCallbackData(
  data: string,
  secret: string,
): { ok: true; action: CallbackActionName; postId: string } | { ok: false; reason: string } {
  if (!data || !secret) return { ok: false, reason: "MISSING_PAYLOAD_OR_SECRET" };
  const parts = data.split(":");
  if (parts.length !== 3) return { ok: false, reason: "INVALID_FORMAT" };

  const [codeRaw, ref, providedSig] = parts;
  if (!codeRaw || !ref || !providedSig) return { ok: false, reason: "EMPTY_SEGMENT" };
  if (!(codeRaw in ACTION_CODE_TO_NAME)) return { ok: false, reason: "UNKNOWN_ACTION" };

  const expectedSig = computeHmacPrefix(`${codeRaw}:${ref}`, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }

  return {
    ok: true,
    action: ACTION_CODE_TO_NAME[codeRaw as CallbackActionCode],
    postId: expandPostId(ref),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRiskTierLabel(tier: RiskTier): string {
  if (tier === "TIER_3_MANDATORY_HITL") return "🚨 TIER 3 HITL";
  if (tier === "TIER_2_SOFT_REVIEW") return "⚠️ TIER 2 SOFT";
  return "✅ TIER 1 READY";
}

function formatBstTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short",
    hour12: false,
  }).format(d)} BST`;
}

/**
 * Format rich Telegram approval caption using HTML parse mode.
 */
export function formatApprovalCaption(card: ApprovalCardData, dashboardBaseUrl: string): string {
  const sponsorLine = !card.sponsorSafe
    ? "🛡 <b>NO AD — TRAGEDY BLOCKED</b>"
    : card.activeSponsorName
      ? `💼 <b>Sponsor:</b> ${escapeHtml(card.activeSponsorName)}`
      : "💼 <b>Sponsor:</b> None (House / Clean)";
  const sourceLabel =
    card.corroborationCount === 1 ? "1 source" : `${card.corroborationCount} sources`;
  const scorePct = (card.factAuditScore * 100).toFixed(1);
  const dashboardUrl = `${dashboardBaseUrl.replace(/\/+$/, "")}/app/newsroom?post=${encodeURIComponent(card.postId)}`;

  return [
    `<b>${formatRiskTierLabel(card.riskTier)}</b> · ${escapeHtml(card.brandName)}`,
    ``,
    `<b>${escapeHtml(card.headline)}</b>`,
    ``,
    `🔎 <b>Corroboration:</b> ${sourceLabel}`,
    `✅ <b>Fact Audit:</b> ${scorePct}%`,
    sponsorLine,
    `🔗 <a href="${escapeHtml(dashboardUrl)}">Open in Newsroom Hub</a>`,
  ].join("\n");
}

/**
 * Build 4-button inline keyboard with HMAC-SHA256 signed `callback_data`.
 */
export function buildApprovalKeyboard(postId: string, callbackSecret: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("Approve & Publish", signCallbackData("approve", postId, callbackSecret))
    .text("Strip Ad & Re-render", signCallbackData("strip_ad", postId, callbackSecret))
    .row()
    .text("Reject", signCallbackData("reject", postId, callbackSecret))
    .text("Hold 1h", signCallbackData("hold_1h", postId, callbackSecret));
}

function formatStatusReport(metrics: SystemStatusMetrics): string {
  const queueLines = Object.entries(metrics.queueDepths).map(
    ([name, d]) =>
      `• <code>${escapeHtml(name)}</code>: W=${d.waiting} A=${d.active} D=${d.delayed} F=${d.failed}`,
  );
  const aiPct =
    metrics.aiDailyCapUsd > 0
      ? ((metrics.aiSpendUsd / metrics.aiDailyCapUsd) * 100).toFixed(0)
      : "0";
  const fcPct =
    metrics.firecrawlDailyCapUsd > 0
      ? ((metrics.firecrawlSpendUsd / metrics.firecrawlDailyCapUsd) * 100).toFixed(0)
      : "0";

  return [
    `<b>NewsPulse OS — Live Status</b>`,
    ``,
    `<b>Renderer:</b> ${metrics.rendererHealthy ? "🟢 Healthy" : "🔴 Degraded"} (${metrics.rendererRssMb.toFixed(0)} MB RSS)`,
    `<b>AI Spend:</b> $${metrics.aiSpendUsd.toFixed(2)} / $${metrics.aiDailyCapUsd.toFixed(2)} (${aiPct}%)`,
    `<b>Firecrawl:</b> $${metrics.firecrawlSpendUsd.toFixed(2)} / $${metrics.firecrawlDailyCapUsd.toFixed(2)} (${fcPct}%)`,
    `<b>Active PR Flights:</b> ${metrics.activePrFlights}`,
    ``,
    `<b>Queue Depths</b>`,
    ...(queueLines.length > 0 ? queueLines : ["• No queues reported"]),
  ].join("\n");
}

function extractOperatorId(ctx: Context): number | undefined {
  return ctx.from?.id;
}

export interface OperatorBotHandle {
  bot: Bot;
  sendApprovalCard(chatId: number, card: ApprovalCardData): Promise<number>;
  getWebhookHandler(secretToken?: string): (req: Request) => Promise<Response>;
}

/**
 * Construct the Solo Operator Telegram Command Bot (`grammy`).
 * Hard-enforces `ALLOWED_TELEGRAM_OPERATOR_IDS` allowlist on EVERY update & callback query.
 */
export function createOperatorBot(deps: OperatorBotDeps): OperatorBotHandle {
  const log = deps.logger ?? defaultLogger;
  const allowedSet = new Set<number>(deps.allowedOperatorIds);
  const bot = new Bot(
    deps.botToken,
    deps.botInfo !== undefined ? { botInfo: deps.botInfo } : undefined,
  );

  // HARD SECURITY GATE: Runs first on every single incoming update & callback query.
  bot.use(async (ctx, next) => {
    const fromId = ctx.from?.id;
    const chatId = ctx.chat?.id ?? ctx.callbackQuery?.message?.chat?.id;
    if (fromId === undefined || !allowedSet.has(fromId)) {
      log.warn(
        {
          event: "telegram_unauthorized_update_blocked",
          from_id: fromId ?? null,
          chat_id: chatId ?? null,
          update_id: ctx.update.update_id,
        },
        "Silently ignored unauthorized Telegram operator update",
      );
      return;
    }
    await next();
  });

  bot.command("status", async (ctx) => {
    const status = await deps.metrics.getSystemStatus();
    await ctx.reply(formatStatusReport(status), { parse_mode: "HTML" });
  });

  bot.command("pending", async (ctx) => {
    const counts = await deps.repo.getPendingCountsByTier();
    await ctx.reply(
      [
        `<b>Pending Editorial Queue (${counts.total})</b>`,
        `• 🚨 TIER 3 HITL: ${counts.TIER_3_MANDATORY_HITL}`,
        `• ⚠️ TIER 2 SOFT: ${counts.TIER_2_SOFT_REVIEW}`,
        `• ✅ TIER 1 READY: ${counts.TIER_1_AUTO}`,
      ].join("\n"),
      { parse_mode: "HTML" },
    );
  });

  bot.command("pause_all", async (ctx) => {
    await deps.queues.pausePublishGlobal();
    log.warn({ operator_id: extractOperatorId(ctx) }, "Master panic switch paused publish-social");
    await ctx.reply("⏸ <b>MASTER PAUSE ACTIVE</b>: <code>publish-social</code> paused globally.", {
      parse_mode: "HTML",
    });
  });

  bot.command("resume_all", async (ctx) => {
    await deps.queues.resumePublishGlobal();
    log.info({ operator_id: extractOperatorId(ctx) }, "Master panic switch resumed publish-social");
    await ctx.reply("▶️ <b>PUBLISHING RESUMED</b>: <code>publish-social</code> active again.", {
      parse_mode: "HTML",
    });
  });

  bot.command("pause_sponsor", async (ctx) => {
    const operatorId = extractOperatorId(ctx);
    const clientName = ctx.match.trim();
    if (!clientName) {
      await ctx.reply("Usage: <code>/pause_sponsor &lt;client_name&gt;</code>", {
        parse_mode: "HTML",
      });
      return;
    }
    if (operatorId === undefined) return;

    const paused = await deps.adOps.emergencyPauseSponsor(clientName, operatorId);
    if (!paused) {
      await ctx.reply(`No active sponsor matched <b>${escapeHtml(clientName)}</b>.`, {
        parse_mode: "HTML",
      });
      return;
    }

    for (const draft of paused.affectedPendingDrafts) {
      const jobId = makeJobId("hot-rerender-kill", [
        draft.orgId,
        draft.draftId,
        paused.advertiserId,
      ]);
      await deps.queues.hotRerenderQueue.add(
        "emergency-sponsor-kill",
        {
          org_id: draft.orgId,
          draft_id: draft.draftId,
          event_type: "EMERGENCY_SPONSOR_KILL",
          advertiser_id: paused.advertiserId,
          correlation_id: draft.correlationId,
        },
        {
          jobId,
          priority: EMERGENCY_SPONSOR_KILL_PRIORITY,
        },
      );
    }

    log.warn(
      {
        operator_id: operatorId,
        advertiser_id: paused.advertiserId,
        paused_flights: paused.pausedFlights,
        hot_rerender_jobs: paused.affectedPendingDrafts.length,
      },
      "Emergency sponsor pause triggered via Telegram",
    );

    await ctx.reply(
      [
        `🛑 <b>EMERGENCY SPONSOR PAUSED</b>: ${escapeHtml(paused.clientName)}`,
        `• Flights paused: ${paused.pausedFlights}`,
        `• Priority-1 hot-rerender jobs dispatched: ${paused.affectedPendingDrafts.length}`,
      ].join("\n"),
      { parse_mode: "HTML" },
    );
  });

  bot.on("callback_query:data", async (ctx) => {
    const operatorId = extractOperatorId(ctx);
    if (operatorId === undefined) return;

    const verified = verifyCallbackData(ctx.callbackQuery.data, deps.callbackSecret);
    if (!verified.ok) {
      log.warn(
        { operator_id: operatorId, reason: verified.reason },
        "Rejected invalid or tampered Telegram callback payload",
      );
      await ctx.answerCallbackQuery({ text: "Invalid or expired action token.", show_alert: true });
      return;
    }

    const { action, postId } = verified;

    if (action === "approve") {
      const res = await deps.repo.approvePostIdempotent(postId, operatorId);
      if (res.status === "ALREADY_APPROVED") {
        await ctx.answerCallbackQuery({
          text: "Already approved — duplicate publish prevented.",
        });
        return;
      }
      if (res.status !== "APPROVED") {
        await ctx.answerCallbackQuery({
          text:
            res.status === "NOT_FOUND"
              ? "Post not found."
              : `Cannot approve from state ${res.currentStatus}.`,
          show_alert: true,
        });
        return;
      }

      for (const platform of res.platforms) {
        const idempotencyKey = makeJobId("publish", [res.orgId, postId, res.brandId, platform]);
        await deps.queues.publishQueue.add(
          "publish-social",
          {
            org_id: res.orgId,
            generated_post_id: postId,
            brand_id: res.brandId,
            platform,
            idempotency_key: idempotencyKey,
            correlation_id: `tg-${ctx.update.update_id}`,
          },
          { jobId: idempotencyKey },
        );
      }

      await ctx.answerCallbackQuery({ text: "Approved & queued for publish." });
      await ctx.editMessageCaption({
        caption: `✅ <b>APPROVED &amp; QUEUED</b> (${res.platforms.length} platforms)\nPost: <code>${escapeHtml(postId)}</code>`,
        parse_mode: "HTML",
      });
      return;
    }

    if (action === "strip_ad") {
      const res = await deps.repo.stripAdAndRerender(postId, operatorId);
      if (!res.ok) {
        await ctx.answerCallbackQuery({ text: "Strip ad re-render failed.", show_alert: true });
        return;
      }
      await ctx.answerCallbackQuery({ text: "Ad stripped — sending clean card." });
      if (res.card) {
        const cleanCard: ApprovalCardData = {
          ...res.card,
          sponsorSafe: false,
          activeSponsorName: null,
        };
        const chatId = ctx.chat?.id ?? ctx.callbackQuery.message?.chat?.id;
        if (chatId !== undefined) {
          await bot.api.sendPhoto(chatId, cleanCard.primaryImageUrl, {
            caption: formatApprovalCaption(cleanCard, deps.dashboardBaseUrl),
            parse_mode: "HTML",
            reply_markup: buildApprovalKeyboard(cleanCard.postId, deps.callbackSecret),
          });
        }
      }
      return;
    }

    if (action === "reject") {
      const res = await deps.repo.rejectPost(postId, operatorId, "Rejected via Telegram bot");
      if (res.status === "NOT_FOUND") {
        await ctx.answerCallbackQuery({ text: "Post not found.", show_alert: true });
        return;
      }
      await ctx.answerCallbackQuery({
        text: res.status === "ALREADY_REJECTED" ? "Already rejected." : "Post rejected.",
      });
      await ctx.editMessageCaption({
        caption: `❌ <b>REJECTED</b>\nPost: <code>${escapeHtml(postId)}</code>`,
        parse_mode: "HTML",
      });
      return;
    }

    if (action === "hold_1h") {
      const res = await deps.repo.holdPost(postId, operatorId, HOLD_DURATION_MINUTES);
      if (res.status === "NOT_FOUND") {
        await ctx.answerCallbackQuery({ text: "Post not found.", show_alert: true });
        return;
      }
      const untilLabel = formatBstTime(res.deferredUntilIso);
      await ctx.answerCallbackQuery({ text: `Held until ${untilLabel}` });
      await ctx.editMessageCaption({
        caption: `⏸ <b>HELD 1H</b> until ${escapeHtml(untilLabel)}\nPost: <code>${escapeHtml(postId)}</code>`,
        parse_mode: "HTML",
      });
    }
  });

  return {
    bot,
    async sendApprovalCard(chatId, card) {
      const sent = await bot.api.sendPhoto(chatId, card.primaryImageUrl, {
        caption: formatApprovalCaption(card, deps.dashboardBaseUrl),
        parse_mode: "HTML",
        reply_markup: buildApprovalKeyboard(card.postId, deps.callbackSecret),
      });
      return sent.message_id;
    },
    getWebhookHandler(secretToken) {
      return webhookCallback(
        bot,
        "std/http",
        secretToken !== undefined ? { secretToken } : undefined,
      );
    },
  };
}
