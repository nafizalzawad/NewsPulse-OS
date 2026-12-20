import { describe, expect, it, vi } from "vitest";
import {
  extractArticleWithCheerio,
  hashCanonicalUrl,
  ingestNewsSource,
  normalizeCanonicalUrl,
  sanitizeArticleText,
  type ClusterQueueProducer,
  type IngestRepository,
  type NewRawArticleInput,
  type NewsSourceRecord,
  type SourceFailureAlert,
} from "./ingest-worker.js";

const BASE_SOURCE: NewsSourceRecord = {
  id: "src-1",
  org_id: "org-1",
  name: "Prothom Alo",
  domain: "prothomalo.com",
  rss_url: "https://www.prothomalo.com/feed",
  fallback_scrape_url: null,
  language: "BN",
  consecutive_failures: 0,
  last_fetched_at: null,
  is_active: true,
};

function makeRssXml(
  items: Array<{ title: string; link: string; desc: string; img?: string }>,
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Test Feed</title>
    ${items
      .map(
        (it) => `<item>
      <title>${it.title}</title>
      <link>${it.link.replace(/&/g, "&amp;")}</link>
      <description><![CDATA[${it.img ? `<img src="${it.img}" alt="photo" />` : ""}${it.desc}]]></description>
      ${it.img ? `<enclosure url="${it.img}" type="image/jpeg" />` : ""}
      <pubDate>Sun, 20 Dec 2026 15:00:00 GMT</pubDate>
    </item>`,
      )
      .join("\n")}
  </channel>
</rss>`;
}

function makeFakeRepo() {
  const inserted = new Map<string, NewRawArticleInput & { id: string }>();
  let failures = 0;
  let resets = 0;
  const repo: IngestRepository = {
    async insertRawArticleIfNew(article) {
      const key = `${article.org_id}:${article.url_hash}`;
      if (inserted.has(key)) {
        return { inserted: false, id: null };
      }
      const id = `art-${inserted.size + 1}`;
      inserted.set(key, { ...article, id });
      return { inserted: true, id };
    },
    async resetSourceHealth() {
      failures = 0;
      resets += 1;
    },
    async incrementSourceFailure() {
      failures += 1;
      return failures;
    },
  };
  return {
    repo,
    inserted,
    getFailures: () => failures,
    getResets: () => resets,
  };
}

function makeFakeQueue() {
  const jobs: Array<{ name: string; data: unknown; jobId: string }> = [];
  const queue: ClusterQueueProducer = {
    async add(name, data, opts) {
      jobs.push({ name, data, jobId: opts.jobId });
      return { id: opts.jobId };
    },
  };
  return { queue, jobs };
}

describe("Stage 1 Ingestion Worker", () => {
  it("normalizes canonical URLs by stripping UTM params, fbclid, fragments, and trailing slash", () => {
    const a = normalizeCanonicalUrl(
      "https://WWW.ProthomAlo.com/business/export-growth/?utm_source=fb&utm_medium=social&fbclid=xyz123#top",
    );
    const b = normalizeCanonicalUrl("https://www.prothomalo.com/business/export-growth/");
    expect(a).toBe("https://www.prothomalo.com/business/export-growth");
    expect(b).toBe(a);
    expect(hashCanonicalUrl(a)).toBe(hashCanonicalUrl(b));
    expect(hashCanonicalUrl(a)).toHaveLength(64);
  });

  it("deduplicates UTM-tagged duplicate articles and strips ALL third-party image URLs", async () => {
    const { repo, inserted } = makeFakeRepo();
    const { queue, jobs } = makeFakeQueue();
    const longBnBody =
      "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২ শতাংশ বেড়েছে। চলতি অর্থবছরে তৈরি পোশাক, তথ্যপ্রযুক্তি ও কৃষি প্রক্রিয়াজাতকরণ খাতে ইতিবাচক ধারা অব্যাহত রয়েছে বলে জানিয়েছে কেন্দ্রীয় ব্যাংক।";
    const rss = makeRssXml([
      {
        title: "রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
        link: "https://www.prothomalo.com/business/story-1/?utm_source=rss&fbclid=abc",
        desc: longBnBody,
        img: "https://images.prothomalo.com/afp-copyrighted-photo.jpg",
      },
      {
        title: "রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
        link: "https://www.prothomalo.com/business/story-1/",
        desc: longBnBody,
        img: "https://images.prothomalo.com/afp-copyrighted-photo.jpg",
      },
    ]);

    const fetchMock = vi.fn(async () => new Response(rss, { status: 200 }));
    const res = await ingestNewsSource(BASE_SOURCE, "corr-1", {
      repo,
      clusterQueue: queue,
      circuitBreaker: {
        assertWithinDailyBudget: vi.fn(),
        recordSpend: vi.fn(),
      },
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(res.itemsSeen).toBe(2);
    expect(res.articlesInserted).toBe(1);
    expect(res.duplicatesSkipped).toBe(1);
    expect(jobs).toHaveLength(1);

    const saved = [...inserted.values()][0];
    expect(saved?.extraction_method).toBe("RSS");
    expect(saved?.raw_body).toBe(saved?.raw_body.normalize("NFC"));
    expect(saved?.raw_body).not.toContain("afp-copyrighted-photo");
    expect(saved?.raw_body).not.toContain("<img");
  });

  it("falls back from Cheerio HTTP 403 -> Firecrawl /v1/scrape with budget check and strips markdown images", async () => {
    const { repo, inserted } = makeFakeRepo();
    const { queue, jobs } = makeFakeQueue();
    const budgetCheck = vi.fn().mockResolvedValue({ allowed: true });
    const recordSpend = vi.fn().mockResolvedValue(0.005);

    const rss = makeRssXml([
      {
        title: "Central bank updates policy corridor",
        link: "https://www.thedailystar.net/business/policy-update",
        desc: "Short teaser only.",
      },
    ]);

    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes("/feed")) {
        return new Response(rss, { status: 200 });
      }
      if (target.includes("thedailystar.net")) {
        return new Response("Forbidden", { status: 403 });
      }
      if (target.includes("/v1/scrape")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              markdown:
                "![Reuters Photo](https://cdn.reuters.com/secret.jpg)\n\n" +
                "Bangladesh Bank lifted the benchmark repo rate by 50 basis points today to curb persistent core inflation across urban and rural retail markets, while maintaining dedicated export financing windows for manufacturing desks.",
              metadata: {
                title: "Central bank updates policy corridor",
                publishedTime: "2026-12-20T15:00:00Z",
                author: "Staff Reporter",
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    });

    const res = await ingestNewsSource(
      { ...BASE_SOURCE, language: "EN", domain: "thedailystar.net" },
      "corr-fc",
      {
        repo,
        clusterQueue: queue,
        circuitBreaker: { assertWithinDailyBudget: budgetCheck, recordSpend },
        fetchFn: fetchMock as unknown as typeof fetch,
        firecrawlApiKey: "test-fc-placeholder",
      },
    );

    expect(res.articlesInserted).toBe(1);
    expect(res.firecrawlFallbacks).toBe(1);
    expect(budgetCheck).toHaveBeenCalledWith("org-1", "firecrawl", expect.any(Number));
    expect(recordSpend).toHaveBeenCalledWith("org-1", "firecrawl", expect.any(Number));
    expect(jobs).toHaveLength(1);

    const saved = [...inserted.values()][0];
    expect(saved?.extraction_method).toBe("FIRECRAWL");
    expect(saved?.raw_body).not.toContain("reuters.com");
    expect(saved?.raw_body).not.toContain("![");
  });

  it("extracts main article body via Cheerio + Readability while stripping ads and og:image", () => {
    const html = `<!DOCTYPE html>
      <html>
        <head>
          <meta property="og:title" content="Dhaka Export Surge" />
          <meta property="og:image" content="https://portal.example/copyrighted.jpg" />
          <meta property="article:published_time" content="2026-12-20T12:00:00Z" />
        </head>
        <body>
          <nav>Top menu link</nav>
          <div class="advertisement">Buy now ad</div>
          <article>
            <h1>Dhaka Export Surge</h1>
            <img src="https://portal.example/lead.jpg" alt="lead" />
            <p>Export earnings in Dhaka expanded sharply during the fourth quarter supported by ready-made garments, pharmaceutical shipments, and growing software exports across European and North American buyers seeking diversified supply chains.</p>
          </article>
          <aside class="related-news">Unrelated story</aside>
        </body>
      </html>`;
    const extracted = extractArticleWithCheerio(html, "https://portal.example/export");
    expect(extracted.title).toBe("Dhaka Export Surge");
    expect(extracted.body_text).toContain("Export earnings in Dhaka expanded sharply");
    expect(extracted.body_text).not.toContain("Buy now ad");
    expect(extracted.body_text).not.toContain("copyrighted.jpg");
    expect(extracted.body_text).not.toContain("lead.jpg");
  });

  it("tracks ETag 304 Not Modified and fires operator Telegram alert at 3 consecutive failures", async () => {
    const { repo, getFailures, getResets } = makeFakeRepo();
    const { queue } = makeFakeQueue();
    const alerts: SourceFailureAlert[] = [];
    const feedCache = new Map();

    // First call: 200 with ETag
    await ingestNewsSource(BASE_SOURCE, "c1", {
      repo,
      clusterQueue: queue,
      circuitBreaker: { assertWithinDailyBudget: vi.fn(), recordSpend: vi.fn() },
      feedCache,
      fetchFn: vi.fn(
        async () =>
          new Response(makeRssXml([]), {
            status: 200,
            headers: { ETag: '"etag-v1"' },
          }),
      ) as unknown as typeof fetch,
    });
    expect(feedCache.get("src-1")?.etag).toBe('"etag-v1"');

    // Second call: 304 Not Modified
    const modRes = await ingestNewsSource(BASE_SOURCE, "c2", {
      repo,
      clusterQueue: queue,
      circuitBreaker: { assertWithinDailyBudget: vi.fn(), recordSpend: vi.fn() },
      feedCache,
      fetchFn: vi.fn(async (_u, init?: RequestInit) => {
        const h = init?.headers as Record<string, string>;
        expect(h["If-None-Match"]).toBe('"etag-v1"');
        return new Response(null, { status: 304 });
      }) as unknown as typeof fetch,
    });
    expect(modRes.notModified).toBe(true);
    expect(getResets()).toBe(2);

    // Three consecutive 503 failures -> alert triggers on failure #3
    const failFetch = vi.fn(
      async () => new Response("Service Unavailable", { status: 503 }),
    ) as unknown as typeof fetch;

    for (let i = 1; i <= 3; i += 1) {
      const fRes = await ingestNewsSource(BASE_SOURCE, `f-${i}`, {
        repo,
        clusterQueue: queue,
        circuitBreaker: { assertWithinDailyBudget: vi.fn(), recordSpend: vi.fn() },
        fetchFn: failFetch,
        onSourceFailureAlert: (alert) => {
          alerts.push(alert);
        },
      });
      expect(fRes.failed).toBe(true);
      expect(getFailures()).toBe(i);
      expect(fRes.alertSent).toBe(i === 3);
    }

    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.sourceName).toBe("Prothom Alo");
    expect(alerts[0]?.errorMessage).toContain("503");
    expect(sanitizeArticleText("বাংলা\u200C ![x](https://a.com/b.jpg) টেক্সট")).toBe("বাংলা টেক্সট");
  });
});
