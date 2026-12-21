import type { Logger } from "pino";
import { describe, expect, it, vi } from "vitest";
import {
  buildApprovalKeyboard,
  createOperatorBot,
  formatApprovalCaption,
  parseAllowedOperatorIds,
  signCallbackData,
  verifyCallbackData,
  type ApprovalCardData,
  type OperatorBotDeps,
} from "./operator-bot.js";

const AUTHORIZED_ID = 123456789;
const UNAUTHORIZED_ID = 987654321;
const SECRET = "super-secret-hmac-key-for-tests";
const POST_ID = "44444444-4444-4444-8444-444444444444";
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const BRAND_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_CARD: ApprovalCardData = {
  orgId: ORG_ID,
  postId: POST_ID,
  brandId: BRAND_ID,
  brandName: "Business Pulse BD",
  headline: "নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
  riskTier: "TIER_2_SOFT_REVIEW",
  corroborationCount: 3,
  factAuditScore: 0.998,
  sponsorSafe: true,
  activeSponsorName: "bKash",
  primaryImageUrl: "https://r2.newspulse.dev/renders/sample.jpg",
  platforms: ["ig_magazine_4_5_v2", "fb_feed_4_5_v2"],
};

const FAKE_BOT_INFO = {
  id: 555000,
  is_bot: true as const,
  first_name: "NewsPulse Operator",
  username: "newspulse_op_bot",
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  supports_guest_queries: false,
  needs_inline_query_location: false,
} as NonNullable<OperatorBotDeps["botInfo"]>;

function makeBotTestEnv() {
  const apiCalls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  const warnSpy = vi.fn();
  const infoSpy = vi.fn();
  const fakeLogger = { warn: warnSpy, info: infoSpy } as unknown as Logger;

  const approvedSet = new Set<string>();
  const publishAdd = vi.fn().mockResolvedValue({ id: "pub-1" });
  const hotRerenderAdd = vi.fn().mockResolvedValue({ id: "hot-1" });
  const pauseGlobal = vi.fn().mockResolvedValue(undefined);
  const resumeGlobal = vi.fn().mockResolvedValue(undefined);
  const stripAdMock = vi.fn().mockResolvedValue({
    ok: true,
    card: { ...SAMPLE_CARD, sponsorSafe: false, activeSponsorName: null },
  });
  const rejectMock = vi.fn().mockResolvedValue({ status: "REJECTED" as const });
  const holdMock = vi.fn().mockResolvedValue({
    status: "HELD" as const,
    deferredUntilIso: "2026-12-21T16:00:00.000Z",
  });
  const emergencyPauseSponsor = vi.fn().mockResolvedValue({
    advertiserId: "adv-bkash",
    clientName: "bKash",
    pausedFlights: 2,
    affectedPendingDrafts: [{ orgId: ORG_ID, draftId: POST_ID, correlationId: "corr-kill-1" }],
  });

  const deps: OperatorBotDeps = {
    botToken: "123456:TEST_TOKEN",
    allowedOperatorIds: [AUTHORIZED_ID],
    callbackSecret: SECRET,
    dashboardBaseUrl: "https://studio.newspulse.dev",
    logger: fakeLogger,
    botInfo: FAKE_BOT_INFO,
    repo: {
      approvePostIdempotent: vi.fn(async (postId: string) => {
        if (approvedSet.has(postId)) {
          return { status: "ALREADY_APPROVED" as const };
        }
        approvedSet.add(postId);
        return {
          status: "APPROVED" as const,
          orgId: ORG_ID,
          brandId: BRAND_ID,
          platforms: SAMPLE_CARD.platforms,
        };
      }),
      stripAdAndRerender: stripAdMock,
      rejectPost: rejectMock,
      holdPost: holdMock,
      getPendingCountsByTier: vi.fn().mockResolvedValue({
        TIER_3_MANDATORY_HITL: 2,
        TIER_2_SOFT_REVIEW: 4,
        TIER_1_AUTO: 7,
        total: 13,
      }),
    },
    queues: {
      publishQueue: { add: publishAdd },
      hotRerenderQueue: { add: hotRerenderAdd },
      pausePublishGlobal: pauseGlobal,
      resumePublishGlobal: resumeGlobal,
    },
    adOps: { emergencyPauseSponsor },
    metrics: {
      getSystemStatus: vi.fn().mockResolvedValue({
        queueDepths: {
          "publish-social": { waiting: 3, active: 1, delayed: 2, failed: 0 },
        },
        rendererHealthy: true,
        rendererRssMb: 184,
        aiSpendUsd: 1.42,
        aiDailyCapUsd: 10,
        firecrawlSpendUsd: 0.25,
        firecrawlDailyCapUsd: 5,
        activePrFlights: 3,
      }),
    },
  };

  const handle = createOperatorBot(deps);
  handle.bot.api.config.use(async (_prev, method, payload) => {
    apiCalls.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: { message_id: 99 } } as never;
  });

  return {
    handle,
    apiCalls,
    warnSpy,
    publishAdd,
    hotRerenderAdd,
    pauseGlobal,
    resumeGlobal,
    stripAdMock,
    rejectMock,
    holdMock,
    emergencyPauseSponsor,
  };
}

function makeMessageUpdate(updateId: number, userId: number, text: string) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: userId, type: "private" as const, first_name: "Op" },
      from: { id: userId, is_bot: false, first_name: "Op" },
      text,
      ...(text.startsWith("/")
        ? {
            entities: [
              {
                offset: 0,
                length: text.split(" ")[0]?.length ?? text.length,
                type: "bot_command" as const,
              },
            ],
          }
        : {}),
    },
  };
}

function makeCallbackUpdate(updateId: number, userId: number, data: string) {
  return {
    update_id: updateId,
    callback_query: {
      id: `cb-${updateId}`,
      from: { id: userId, is_bot: false, first_name: "Op" },
      chat_instance: "chat-inst-1",
      data,
      message: {
        message_id: 42,
        date: Math.floor(Date.now() / 1000),
        chat: { id: userId, type: "private" as const, first_name: "Op" },
        caption: "Draft",
      },
    },
  };
}

describe("Solo Operator Telegram Command Bot", () => {
  it("parses allowlist fail-closed and signs/verifies HMAC callback payloads within 64 bytes", () => {
    expect(parseAllowedOperatorIds("12345, 67890, bad, -1")).toEqual([12345, 67890]);
    expect(parseAllowedOperatorIds("")).toEqual([]);

    const signed = signCallbackData("approve", POST_ID, SECRET);
    expect(Buffer.byteLength(signed, "utf8")).toBeLessThanOrEqual(64);
    expect(verifyCallbackData(signed, SECRET)).toEqual({
      ok: true,
      action: "approve",
      postId: POST_ID,
    });
    expect(verifyCallbackData(`${signed.slice(0, -1)}x`, SECRET).ok).toBe(false);

    const caption = formatApprovalCaption(SAMPLE_CARD, "https://studio.newspulse.dev");
    expect(caption).toContain("TIER 2 SOFT");
    expect(caption).toContain("3 sources");
    expect(caption).toContain("99.8%");
    expect(caption).toContain("bKash");
    expect(buildApprovalKeyboard(POST_ID, SECRET).inline_keyboard).toHaveLength(2);

    const tragedyCaption = formatApprovalCaption(
      { ...SAMPLE_CARD, sponsorSafe: false, activeSponsorName: null },
      "https://studio.newspulse.dev",
    );
    expect(tragedyCaption).toContain("NO AD — TRAGEDY BLOCKED");
  });

  it("silently ignores and logs unauthorized user IDs on commands and callbacks", async () => {
    const env = makeBotTestEnv();

    await env.handle.bot.handleUpdate(makeMessageUpdate(1, UNAUTHORIZED_ID, "/status"));
    await env.handle.bot.handleUpdate(
      makeCallbackUpdate(2, UNAUTHORIZED_ID, signCallbackData("approve", POST_ID, SECRET)),
    );

    expect(env.apiCalls).toHaveLength(0);
    expect(env.publishAdd).not.toHaveBeenCalled();
    expect(env.warnSpy).toHaveBeenCalledTimes(2);
  });

  it("makes [Approve & Publish] strictly idempotent on double-tap", async () => {
    const env = makeBotTestEnv();
    const approveData = signCallbackData("approve", POST_ID, SECRET);

    await env.handle.bot.handleUpdate(makeCallbackUpdate(10, AUTHORIZED_ID, approveData));
    await env.handle.bot.handleUpdate(makeCallbackUpdate(11, AUTHORIZED_ID, approveData));

    // Only the FIRST tap enqueues the 2 platforms; second tap does NOT double-publish!
    expect(env.publishAdd).toHaveBeenCalledTimes(2);
    const secondAnswer = env.apiCalls.filter((c) => c.method === "answerCallbackQuery")[1];
    expect(String(secondAnswer?.payload["text"] ?? "")).toContain("duplicate publish prevented");
  });

  it("handles [Strip Ad & Re-render], [Reject], [Hold 1h], and tampered HMAC rejection", async () => {
    const env = makeBotTestEnv();

    await env.handle.bot.handleUpdate(
      makeCallbackUpdate(20, AUTHORIZED_ID, signCallbackData("strip_ad", POST_ID, SECRET)),
    );
    expect(env.stripAdMock).toHaveBeenCalledWith(POST_ID, AUTHORIZED_ID);
    expect(env.apiCalls.some((c) => c.method === "sendPhoto")).toBe(true);

    await env.handle.bot.handleUpdate(
      makeCallbackUpdate(21, AUTHORIZED_ID, signCallbackData("reject", POST_ID, SECRET)),
    );
    expect(env.rejectMock).toHaveBeenCalledTimes(1);

    await env.handle.bot.handleUpdate(
      makeCallbackUpdate(22, AUTHORIZED_ID, signCallbackData("hold_1h", POST_ID, SECRET)),
    );
    expect(env.holdMock).toHaveBeenCalledWith(POST_ID, AUTHORIZED_ID, 60);

    await env.handle.bot.handleUpdate(
      makeCallbackUpdate(23, AUTHORIZED_ID, "ap:44444444444444448444444444444444:deadbeef0000"),
    );
    expect(env.warnSpy).toHaveBeenCalled();
  });

  it("executes /status, /pending, /pause_all, /resume_all, and /pause_sponsor -> Priority-1 ad-hot-rerender", async () => {
    const env = makeBotTestEnv();

    await env.handle.bot.handleUpdate(makeMessageUpdate(30, AUTHORIZED_ID, "/status"));
    const statusText = String(env.apiCalls.at(-1)?.payload["text"] ?? "");
    expect(statusText).toContain("184 MB RSS");
    expect(statusText).toContain("$1.42 / $10.00");
    expect(statusText).toContain("Active PR Flights:</b> 3");

    await env.handle.bot.handleUpdate(makeMessageUpdate(31, AUTHORIZED_ID, "/pending"));
    expect(String(env.apiCalls.at(-1)?.payload["text"] ?? "")).toContain("(13)");

    await env.handle.bot.handleUpdate(makeMessageUpdate(32, AUTHORIZED_ID, "/pause_all"));
    expect(env.pauseGlobal).toHaveBeenCalledTimes(1);

    await env.handle.bot.handleUpdate(makeMessageUpdate(33, AUTHORIZED_ID, "/resume_all"));
    expect(env.resumeGlobal).toHaveBeenCalledTimes(1);

    await env.handle.bot.handleUpdate(makeMessageUpdate(34, AUTHORIZED_ID, "/pause_sponsor bKash"));
    expect(env.emergencyPauseSponsor).toHaveBeenCalledWith("bKash", AUTHORIZED_ID);
    expect(env.hotRerenderAdd).toHaveBeenCalledWith(
      "emergency-sponsor-kill",
      expect.objectContaining({
        event_type: "EMERGENCY_SPONSOR_KILL",
        advertiser_id: "adv-bkash",
        draft_id: POST_ID,
      }),
      expect.objectContaining({ priority: 1 }),
    );
  });
});
