import { describe, expect, it, vi } from "vitest";
import {
  MetaRateLimitError,
  evaluatePublishPacing,
  inspectProactiveRateLimitWarning,
  parseMetaRateLimitDelayMs,
  type RedisPacerClient,
} from "../lib/publish-pacer.js";
import { ANALYTICS_SNAPSHOT_DELAYS_MS, type HarvestAnalyticsPayload } from "../queues/registry.js";
import {
  processPublishSocialJob,
  type PublishJobRecord,
  type PublishSocialRepository,
} from "../workers/publish-worker.js";
import {
  type MetaContainerError,
  publishFacebookPhoto,
  publishInstagramCarousel,
  publishInstagramSingle,
  publishThreadsPost,
} from "./meta-publisher.js";

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function makeInMemoryRedis(): RedisPacerClient & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, value);
      return "OK";
    },
  };
}

describe("Meta Graph API Publisher & Anti-Spam Pacing", () => {
  it("publishes Facebook Page photo and resolves canonical live_post_url", async () => {
    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toContain("/v21.0/123456/photos");
      expect(init?.method).toBe("POST");
      const bodyStr = String(init?.body ?? "");
      expect(bodyStr).toContain("url=https%3A%2F%2Fr2.newspulse.dev%2Fcard.jpg");
      return jsonRes({ id: "999", post_id: "123456_7890" });
    });

    const result = await publishFacebookPhoto(
      {
        pageId: "123456",
        accessToken: "fb-token",
        imageUrl: "https://r2.newspulse.dev/card.jpg",
        caption: "নীতি সুদহার ১০% · সূত্র: বাংলাদেশ ব্যাংক",
      },
      { fetchFn: fetchSpy },
    );

    expect(result.platform).toBe("FACEBOOK");
    expect(result.externalPostId).toBe("123456_7890");
    expect(result.livePostUrl).toBe("https://www.facebook.com/123456_7890");
  });

  it("handles Instagram single card IN_PROGRESS -> FINISHED polling and permalink lookup", async () => {
    let pollCount = 0;
    const sleepSpy = vi.fn().mockResolvedValue(undefined);

    const fetchSpy = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/ig-1/media")) return jsonRes({ id: "cont-1" });
      if (u.includes("/cont-1?fields=status_code")) {
        pollCount += 1;
        return jsonRes({ status_code: pollCount < 2 ? "IN_PROGRESS" : "FINISHED" });
      }
      if (u.endsWith("/ig-1/media_publish")) return jsonRes({ id: "media-99" });
      if (u.includes("/media-99?fields=permalink")) {
        return jsonRes({ permalink: "https://www.instagram.com/p/C99xyz/" });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const res = await publishInstagramSingle(
      {
        igUserId: "ig-1",
        accessToken: "ig-token",
        imageUrl: "https://r2.newspulse.dev/ig.jpg",
        caption: "Bangladesh Bank update",
      },
      { fetchFn: fetchSpy, sleepFn: sleepSpy, randomFn: () => 0.5, initialPollDelayMs: 100 },
    );

    expect(pollCount).toBe(2);
    expect(sleepSpy).toHaveBeenCalledTimes(1);
    expect(res.externalPostId).toBe("media-99");
    expect(res.livePostUrl).toBe("https://www.instagram.com/p/C99xyz/");
  });

  it("aborts Instagram container cleanly on ERROR and EXPIRED with exact Meta subcode", async () => {
    const fetchErr = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/ig-1/media")) return jsonRes({ id: "cont-err" });
      return jsonRes({
        status_code: "ERROR",
        error: { code: 9004, error_subcode: 2207026, message: "Invalid aspect ratio" },
      });
    });

    await expect(
      publishInstagramSingle(
        {
          igUserId: "ig-1",
          accessToken: "tok",
          imageUrl: "https://r2.newspulse.dev/bad.jpg",
          caption: "Bad aspect",
        },
        { fetchFn: fetchErr, sleepFn: async () => undefined },
      ),
    ).rejects.toMatchObject({
      name: "MetaContainerError",
      containerStatus: "ERROR",
      errorSubcode: 2207026,
    } satisfies Partial<MetaContainerError>);

    const fetchExp = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/ig-1/media")) return jsonRes({ id: "cont-exp" });
      return jsonRes({ status_code: "EXPIRED" });
    });

    await expect(
      publishInstagramSingle(
        {
          igUserId: "ig-1",
          accessToken: "tok",
          imageUrl: "https://r2.newspulse.dev/exp.jpg",
          caption: "Expired",
        },
        { fetchFn: fetchExp, sleepFn: async () => undefined },
      ),
    ).rejects.toMatchObject({ containerStatus: "EXPIRED" });
  });

  it("publishes 4-slide Instagram carousel preserving strict child container order", async () => {
    const slideUrlsCreated: string[] = [];
    let parentChildrenParam = "";

    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const bodyStr = String(init?.body ?? "");
      if (u.endsWith("/ig-1/media") && bodyStr.includes("is_carousel_item=true")) {
        const params = new URLSearchParams(bodyStr);
        slideUrlsCreated.push(params.get("image_url") ?? "");
        return jsonRes({ id: `child-${slideUrlsCreated.length}` });
      }
      if (u.endsWith("/ig-1/media") && bodyStr.includes("media_type=CAROUSEL")) {
        parentChildrenParam = new URLSearchParams(bodyStr).get("children") ?? "";
        return jsonRes({ id: "parent-1" });
      }
      if (u.includes("/parent-1?fields=status_code")) return jsonRes({ status_code: "FINISHED" });
      if (u.endsWith("/ig-1/media_publish")) return jsonRes({ id: "car-pub-1" });
      if (u.includes("/car-pub-1?fields=permalink")) {
        return jsonRes({ permalink: "https://www.instagram.com/p/CAR1/" });
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const slides = [
      "https://r2.newspulse.dev/s1.jpg",
      "https://r2.newspulse.dev/s2.jpg",
      "https://r2.newspulse.dev/s3.jpg",
      "https://r2.newspulse.dev/s4.jpg",
    ];
    const res = await publishInstagramCarousel(
      { igUserId: "ig-1", accessToken: "tok", imageUrls: slides, caption: "4-slide deck" },
      { fetchFn: fetchSpy, sleepFn: async () => undefined },
    );

    expect(slideUrlsCreated).toEqual(slides);
    expect(parentChildrenParam).toBe("child-1,child-2,child-3,child-4");
    expect(res.childContainerIds).toEqual(["child-1", "child-2", "child-3", "child-4"]);
    expect(res.livePostUrl).toBe("https://www.instagram.com/p/CAR1/");
  });

  it("throws MetaRateLimitError on HTTP 429 and parses X-Business-Use-Case-Usage backoff headers", async () => {
    const headers = new Headers({
      "X-Business-Use-Case-Usage": JSON.stringify({
        "123": [{ call_count: 96, total_time: 50, estimated_time_to_regain_access: 2 }],
      }),
    });
    expect(parseMetaRateLimitDelayMs(headers, 60_000, () => 0)).toBe(120_000);
    expect(inspectProactiveRateLimitWarning(headers, () => 0)).toBe(120_000);

    const fetch429 = vi.fn(async () =>
      jsonRes({ error: { message: "Too many calls" } }, 429, { "Retry-After": "45" }),
    );
    await expect(
      publishFacebookPhoto(
        {
          pageId: "123",
          accessToken: "tok",
          imageUrl: "https://r2.newspulse.dev/c.jpg",
          caption: "cap",
        },
        { fetchFn: fetch429, randomFn: () => 0 },
      ),
    ).rejects.toBeInstanceOf(MetaRateLimitError);
  });

  it("supports Threads 2-step container publish", async () => {
    const fetchSpy = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/th-1/threads")) return jsonRes({ id: "th-cont-1" });
      if (u.includes("/th-cont-1?fields=status_code")) return jsonRes({ status_code: "FINISHED" });
      if (u.endsWith("/th-1/threads_publish")) return jsonRes({ id: "th-pub-1" });
      return jsonRes({ permalink: "https://www.threads.net/@newspulse/post/TH1" });
    });

    const res = await publishThreadsPost(
      {
        threadsUserId: "th-1",
        accessToken: "tok",
        text: "Short Threads update",
        imageUrl: "https://r2.newspulse.dev/th.jpg",
      },
      { fetchFn: fetchSpy, sleepFn: async () => undefined },
    );
    expect(res.platform).toBe("THREADS");
    expect(res.livePostUrl).toBe("https://www.threads.net/@newspulse/post/TH1");
  });

  it("enforces 35-minute pacing deferral, idempotency guard, ledger updates, and +2h/+24h/+48h analytics", async () => {
    const redis = makeInMemoryRedis();
    const baseMs = Date.parse("2026-12-21T15:00:00Z");

    const analyticsAdded: Array<{ name: string; data: HarvestAnalyticsPayload; delay: number }> =
      [];
    const ledgerUpdated: Array<{ livePostUrl: string; publishedAtIso: string }> = [];
    const markPublished = vi.fn().mockResolvedValue(undefined);
    const deferSpy = vi.fn().mockResolvedValue(undefined);

    const job: PublishJobRecord = {
      id: "job-1",
      org_id: "org-1",
      generated_post_id: "post-1",
      brand_id: "brand-bp",
      platform: "fb_feed_4_5_v2",
      idempotency_key: "idem-1",
      status: "QUEUED",
    };

    const repo: PublishSocialRepository = {
      getJobByIdempotencyKey: vi.fn(async () => job),
      getPublishContext: vi.fn(async () => ({
        minPostIntervalMinutes: 35,
        externalAccountId: "page-1",
        accessToken: "fb-tok",
        caption: "Bangladesh Bank update",
        imageUrl: "https://r2.newspulse.dev/fb.jpg",
      })),
      markJobPublished: markPublished,
      updateAdDeliveryLedgerUrls: vi.fn(async (params) => {
        ledgerUpdated.push({
          livePostUrl: params.livePostUrl,
          publishedAtIso: params.publishedAtIso,
        });
      }),
    };

    const payload = {
      org_id: "org-1",
      generated_post_id: "post-1",
      brand_id: "brand-bp",
      platform: "fb_feed_4_5_v2",
      idempotency_key: "idem-1",
      correlation_id: "corr-1",
    };

    // 1. First publish succeeds and schedules +2h, +24h, +48h analytics jobs.
    const first = await processPublishSocialJob(payload, {
      repo,
      redis,
      analyticsQueue: {
        async add(name, data, opts) {
          analyticsAdded.push({ name, data, delay: opts.delay });
          return { id: opts.jobId };
        },
      },
      metaOptions: {
        fetchFn: async () => jsonRes({ post_id: "page-1_555" }),
      },
      nowMsFn: () => baseMs,
    });

    expect(first.status).toBe("PUBLISHED");
    expect(markPublished).toHaveBeenCalledTimes(1);
    expect(ledgerUpdated[0]?.livePostUrl).toBe("https://www.facebook.com/page-1_555");
    expect(analyticsAdded.map((a) => a.delay)).toEqual([
      ANALYTICS_SNAPSHOT_DELAYS_MS["2H"],
      ANALYTICS_SNAPSHOT_DELAYS_MS["24H"],
      ANALYTICS_SNAPSHOT_DELAYS_MS["48H"],
    ]);

    // 2. Second job 10 minutes later on same (brand, platform) is DEFERRED by exact 25 minutes.
    const pacing = await evaluatePublishPacing(
      redis,
      "brand-bp",
      "fb_feed_4_5_v2",
      35,
      baseMs + 10 * 60_000,
    );
    expect(pacing.allowed).toBe(false);
    expect(pacing.delayMs).toBe(25 * 60_000);

    const deferred = await processPublishSocialJob(payload, {
      repo,
      redis,
      analyticsQueue: {
        async add() {
          return {};
        },
      },
      nowMsFn: () => baseMs + 10 * 60_000,
      onDeferJob: deferSpy,
    });
    expect(deferred.status).toBe("DEFERRED");
    expect(deferSpy).toHaveBeenCalledTimes(1);

    // 3. Replaying an already-PUBLISHED job skips Meta call completely (crash-safe idempotency).
    job.status = "PUBLISHED";
    job.live_post_url = "https://www.facebook.com/page-1_555";
    const metaSpy = vi.fn();
    const skipped = await processPublishSocialJob(payload, {
      repo,
      redis,
      analyticsQueue: {
        async add() {
          return {};
        },
      },
      metaOptions: { fetchFn: metaSpy },
      nowMsFn: () => baseMs + 60 * 60_000,
    });
    expect(skipped.status).toBe("SKIPPED_ALREADY_PUBLISHED");
    expect(metaSpy).not.toHaveBeenCalled();
  });
});
