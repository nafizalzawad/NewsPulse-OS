import { describe, expect, it, vi } from "vitest";
import type { RedisPacerClient } from "../lib/publish-pacer.js";
import {
  processPublishSocialJob,
  type PublishJobRecord,
  type PublishSocialRepository,
} from "../workers/publish-worker.js";
import { publishLinkedInPost, resolveLinkedInVersion } from "./linkedin-publisher.js";
import {
  createPublisherRegistry,
  normalizePublisherPlatform,
  resolvePublisherAdapter,
} from "./registry.js";
import {
  TELEGRAM_CAPTION_MAX_CHARS,
  buildTelegramHtmlCaption,
  publishTelegramChannelPhoto,
} from "./telegram-channel-publisher.js";
import { PlatformDisabledError } from "./types.js";
import { X_TWEET_MAX_CHARS, publishXPost, truncateTweetText } from "./x-publisher.js";

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function makeInMemoryRedis(): RedisPacerClient {
  const store = new Map<string, string>();
  return {
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, value);
      return "OK";
    },
  };
}

describe("Secondary Channel Publishers & SocialPublisherAdapter Registry", () => {
  it("normalizes all 6 platforms and routes through unified registry", () => {
    expect(normalizePublisherPlatform("fb_feed_4_5_v2")).toBe("FACEBOOK");
    expect(normalizePublisherPlatform("ig_carousel_4_5_v2")).toBe("INSTAGRAM");
    expect(normalizePublisherPlatform("threads")).toBe("THREADS");
    expect(normalizePublisherPlatform("telegram_card_16_9_v2")).toBe("TELEGRAM");
    expect(normalizePublisherPlatform("li_editorial_paper_4_5_v2")).toBe("LINKEDIN");
    expect(normalizePublisherPlatform("x_split_pane_16_9_v2")).toBe("X");
    expect(() => normalizePublisherPlatform("tiktok_unknown")).toThrow(
      /Unsupported social publish platform/,
    );

    const registry = createPublisherRegistry({ xOptions: { enabled: false } });
    expect(registry.TELEGRAM.isEnabled()).toBe(true);
    expect(registry.LINKEDIN.isEnabled()).toBe(true);
    expect(registry.X.isEnabled()).toBe(false);
    expect(() =>
      resolvePublisherAdapter("x_split_pane_16_9_v2", { xOptions: { enabled: false } }),
    ).toThrow(PlatformDisabledError);
  });

  it("Telegram escapes HTML, enforces <= 1024-char caption, and persists t.me URL to ledger via worker", async () => {
    const longBody = `বাংলাদেশ ব্যাংকের <b>নতুন</b> ঘোষণা & "রেপো রেট" বৃদ্ধি — ${"গুরুত্বপূর্ণ অর্থনৈতিক তথ্য ".repeat(60)}`;
    const caption = buildTelegramHtmlCaption({
      body: longBody,
      sourceUrl: "https://www.tbsnews.net/economy/bd-bank-rate",
      channelUrl: "https://t.me/businesspulsebd",
    });

    expect(caption.length).toBeLessThanOrEqual(TELEGRAM_CAPTION_MAX_CHARS);
    expect(caption).toContain("&lt;b&gt;নতুন&lt;/b&gt;");
    expect(caption).toContain("&amp;");
    expect(caption).toContain("&quot;রেপো রেট&quot;");
    expect(caption).toContain('<a href="https://www.tbsnews.net/economy/bd-bank-rate">Source</a>');
    expect(caption).toContain('<a href="https://t.me/businesspulsebd">Channel</a>');

    let capturedBody: Record<string, unknown> | undefined;
    const fetchSpy = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return jsonRes({
        ok: true,
        result: {
          message_id: 4281,
          chat: { id: -1001234567890, username: "businesspulsebd" },
        },
      });
    });

    const job: PublishJobRecord = {
      id: "pub-tg-1",
      org_id: "org-a",
      generated_post_id: "post-42",
      brand_id: "brand-1",
      platform: "telegram_card_16_9_v2",
      idempotency_key: "pub:org-a:post-42:telegram_card_16_9_v2",
      status: "QUEUED",
    };

    const markJobPublished = vi.fn(async () => undefined);
    const updateAdDeliveryLedgerUrls = vi.fn(async () => undefined);
    const analyticsAdd = vi.fn(async () => undefined);

    const repo: PublishSocialRepository = {
      getJobByIdempotencyKey: async () => job,
      getPublishContext: async () => ({
        minPostIntervalMinutes: 35,
        externalAccountId: "@businesspulsebd",
        accessToken: "tg-bot-token-test",
        caption: "রেপো রেট ৫০ বেসিস পয়েন্ট বেড়ে ১০% — বিস্তারিত",
        imageUrl: "https://r2.newspulse.dev/renders/tg_card.jpg",
        sourceUrl: "https://www.tbsnews.net/economy/bd-bank-rate",
        channelUsername: "businesspulsebd",
        channelUrl: "https://t.me/businesspulsebd",
      }),
      markJobPublished,
      updateAdDeliveryLedgerUrls,
    };

    const outcome = await processPublishSocialJob(
      {
        org_id: "org-a",
        generated_post_id: "post-42",
        brand_id: "brand-1",
        platform: "telegram_card_16_9_v2",
        idempotency_key: job.idempotency_key,
        correlation_id: "corr-tg-1",
      },
      {
        repo,
        redis: makeInMemoryRedis(),
        analyticsQueue: { add: analyticsAdd },
        publisherRegistryConfig: { telegramOptions: { fetchFn: fetchSpy } },
        nowMsFn: () => Date.parse("2026-12-21T12:00:00Z"),
      },
    );

    expect(outcome).toMatchObject({
      status: "PUBLISHED",
      publishJobId: "pub-tg-1",
      externalPostId: "4281",
      livePostUrl: "https://t.me/businesspulsebd/4281",
      analyticsJobsScheduled: 3,
    });
    expect(capturedBody?.["parse_mode"]).toBe("HTML");
    expect(capturedBody?.["photo"]).toBe("https://r2.newspulse.dev/renders/tg_card.jpg");
    expect(markJobPublished).toHaveBeenCalledWith(
      expect.objectContaining({
        publishJobId: "pub-tg-1",
        livePostUrl: "https://t.me/businesspulsebd/4281",
      }),
    );
    expect(updateAdDeliveryLedgerUrls).toHaveBeenCalledWith(
      expect.objectContaining({
        publishJobId: "pub-tg-1",
        platform: "telegram_card_16_9_v2",
        livePostUrl: "https://t.me/businesspulsebd/4281",
      }),
    );
    expect(analyticsAdd).toHaveBeenCalledTimes(3);

    await expect(
      publishTelegramChannelPhoto(
        {
          botToken: "tok",
          chatId: "-100999888",
          imageUrl: "https://r2.newspulse.dev/tg.jpg",
          caption: "No username",
        },
        {
          fetchFn: vi.fn(async () =>
            jsonRes({ ok: true, result: { message_id: 9, chat: { id: -100999888 } } }),
          ),
        },
      ),
    ).rejects.toThrow(/channel_username is required/);
  });

  it("LinkedIn uploads single briefing image with pinned LinkedIn-Version header", async () => {
    const calls: Array<{ url: string; method: string; version: string | null; body: string }> = [];
    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const headers = new Headers(init?.headers);
      calls.push({
        url: u,
        method: init?.method ?? "GET",
        version: headers.get("LinkedIn-Version"),
        body:
          init?.body instanceof Buffer
            ? `<binary:${init.body.byteLength}>`
            : String(init?.body ?? ""),
      });
      if (u.includes("/rest/images?action=initializeUpload")) {
        return jsonRes({
          value: {
            uploadUrl: "https://api.linkedin.com/mediaUpload/img-1",
            image: "urn:li:image:D5622AQF123",
          },
        });
      }
      if (u === "https://r2.newspulse.dev/li-card.jpg") {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      if (u === "https://api.linkedin.com/mediaUpload/img-1") {
        return new Response(null, { status: 201 });
      }
      if (u.endsWith("/rest/posts")) {
        return new Response(null, {
          status: 201,
          headers: { "x-restli-id": "urn:li:share:727654321" },
        });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const result = await publishLinkedInPost(
      {
        organizationId: "12345678",
        accessToken: "li-token",
        commentary: "Bangladesh Bank Monetary Policy Brief",
        imageUrl: "https://r2.newspulse.dev/li-card.jpg",
      },
      { linkedInVersion: "202504", fetchFn: fetchSpy },
    );

    expect(result.platform).toBe("LINKEDIN");
    expect(result.externalPostId).toBe("urn:li:share:727654321");
    expect(result.mediaId).toBe("urn:li:image:D5622AQF123");
    expect(result.livePostUrl).toBe(
      "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A727654321/",
    );
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://api.linkedin.com/rest/images?action=initializeUpload",
      "GET https://r2.newspulse.dev/li-card.jpg",
      "PUT https://api.linkedin.com/mediaUpload/img-1",
      "POST https://api.linkedin.com/rest/posts",
    ]);
    expect(calls[0]?.version).toBe("202504");
    expect(calls[3]?.version).toBe("202504");
    expect(calls[3]?.body).toContain("urn:li:organization:12345678");
    expect(() => resolveLinkedInVersion({ linkedInVersion: "2025-04" })).toThrow(
      /Invalid LinkedIn-Version/,
    );
  });

  it("LinkedIn uploads multi-page executive briefing PDF carousel via /rest/documents", async () => {
    const calls: string[] = [];
    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.includes("/rest/documents?action=initializeUpload")) {
        return jsonRes({
          value: {
            uploadUrl: "https://api.linkedin.com/mediaUpload/doc-77",
            document: "urn:li:document:D5610AQE77",
          },
        });
      }
      if (u === "https://r2.newspulse.dev/li-brief.pdf") {
        return new Response(new Uint8Array([37, 80, 68, 70]), {
          status: 200,
          headers: { "content-type": "application/pdf" },
        });
      }
      if (u === "https://api.linkedin.com/mediaUpload/doc-77") {
        return new Response(null, { status: 201 });
      }
      if (u.endsWith("/rest/posts")) {
        const payload = JSON.parse(String(init?.body ?? "{}")) as {
          content?: { media?: { id?: string; title?: string } };
        };
        expect(payload.content?.media?.id).toBe("urn:li:document:D5610AQE77");
        expect(payload.content?.media?.title).toBe("Q4 Banking Brief");
        return new Response(null, {
          status: 201,
          headers: { "x-restli-id": "urn:li:ugcPost:99887766" },
        });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const result = await publishLinkedInPost(
      {
        organizationId: "urn:li:organization:87654321",
        accessToken: "li-token",
        commentary: "Full executive PDF briefing",
        pdfDocumentUrl: "https://r2.newspulse.dev/li-brief.pdf",
        documentTitle: "Q4 Banking Brief",
      },
      { linkedInVersion: "202501", fetchFn: fetchSpy },
    );

    expect(result.mediaId).toBe("urn:li:document:D5610AQE77");
    expect(result.externalPostId).toBe("urn:li:ugcPost:99887766");
    expect(calls).toEqual([
      "POST https://api.linkedin.com/rest/documents?action=initializeUpload",
      "GET https://r2.newspulse.dev/li-brief.pdf",
      "PUT https://api.linkedin.com/mediaUpload/doc-77",
      "POST https://api.linkedin.com/rest/posts",
    ]);
  });

  it("X publisher fails closed by default when ENABLE_X_PUBLISHER is false and never calls fetch", async () => {
    const fetchSpy = vi.fn();
    await expect(
      publishXPost(
        {
          accessToken: "x-token",
          text: "Should never send",
          imageUrl: "https://r2.newspulse.dev/x.jpg",
        },
        { enabled: false, fetchFn: fetchSpy },
      ),
    ).rejects.toBeInstanceOf(PlatformDisabledError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("X publisher uploads media and posts <= 280-char Bangla/English tweet when enabled", async () => {
    const longTweet = `BD Bank raises policy rate by +50 bps: ${"বাংলাদেশের অর্থনীতির সর্বশেষ আপডেট ".repeat(20)}`;
    const truncated = truncateTweetText(longTweet);
    expect(Array.from(truncated).length).toBeLessThanOrEqual(X_TWEET_MAX_CHARS);

    let postedText = "";
    let postedMediaIds: string[] = [];

    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u === "https://r2.newspulse.dev/x-split.jpg") {
        return new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      if (u.includes("upload.twitter.com/1.1/media/upload.json")) {
        return jsonRes({ media_id_string: "189999000111" });
      }
      if (u.endsWith("/2/tweets")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          text?: string;
          media?: { media_ids?: string[] };
        };
        postedText = body.text ?? "";
        postedMediaIds = body.media?.media_ids ?? [];
        return jsonRes({ data: { id: "190000123456", text: postedText } });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const result = await publishXPost(
      {
        accessToken: "x-token",
        text: longTweet,
        imageUrl: "https://r2.newspulse.dev/x-split.jpg",
      },
      { enabled: true, fetchFn: fetchSpy },
    );

    expect(Array.from(postedText).length).toBeLessThanOrEqual(X_TWEET_MAX_CHARS);
    expect(postedMediaIds).toEqual(["189999000111"]);
    expect(result).toEqual({
      platform: "X",
      externalPostId: "190000123456",
      livePostUrl: "https://x.com/i/web/status/190000123456",
      mediaId: "189999000111",
      rateLimitHintMs: null,
    });
  });
});
