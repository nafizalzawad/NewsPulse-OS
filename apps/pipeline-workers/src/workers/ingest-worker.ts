import crypto from "node:crypto";
import { Readability } from "@mozilla/readability";
import * as cheerio from "cheerio";
import { JSDOM } from "jsdom";
import Parser from "rss-parser";
import type { CostCircuitBreaker } from "../lib/cost-circuit-breaker.js";
import { makeJobId } from "../lib/idempotency.js";
import type { ClusterArticlesPayload } from "../queues/registry.js";

export type ExtractionMethod = "RSS" | "CHEERIO" | "FIRECRAWL";
export type SourceLanguage = "BN" | "EN" | "BILINGUAL";

export interface NewsSourceRecord {
  id: string;
  org_id: string;
  name: string;
  domain: string;
  rss_url: string | null;
  fallback_scrape_url: string | null;
  language: SourceLanguage;
  consecutive_failures: number;
  last_fetched_at: string | null;
  is_active: boolean;
}

export interface NewRawArticleInput {
  org_id: string;
  source_id: string;
  canonical_url: string;
  url_hash: string;
  title: string;
  raw_body: string;
  published_at: string | null;
  language: SourceLanguage;
  extraction_method: ExtractionMethod;
}

export interface ExtractedArticleText {
  title: string;
  body_text: string;
  published_at: string | null;
  author: string | null;
  extraction_method: ExtractionMethod;
}

export interface FeedCacheEntry {
  etag?: string;
  lastModified?: string;
}

export interface IngestRepository {
  /** Execute `INSERT ... ON CONFLICT (org_id, url_hash) DO NOTHING RETURNING id`. */
  insertRawArticleIfNew(
    article: NewRawArticleInput,
  ): Promise<{ inserted: boolean; id: string | null }>;
  resetSourceHealth(sourceId: string, orgId: string, fetchedAtIso: string): Promise<void>;
  incrementSourceFailure(sourceId: string, orgId: string): Promise<number>;
}

export interface ClusterQueueProducer {
  add(name: string, data: ClusterArticlesPayload, opts: { jobId: string }): Promise<unknown>;
}

export interface SourceFailureAlert {
  orgId: string;
  sourceId: string;
  sourceName: string;
  domain: string;
  consecutiveFailures: number;
  errorMessage: string;
}

export interface IngestWorkerDeps {
  repo: IngestRepository;
  clusterQueue: ClusterQueueProducer;
  circuitBreaker: Pick<CostCircuitBreaker, "assertWithinDailyBudget" | "recordSpend">;
  fetchFn?: typeof fetch;
  feedCache?: Map<string, FeedCacheEntry>;
  onSourceFailureAlert?: (alert: SourceFailureAlert) => Promise<void> | void;
  firecrawlApiUrl?: string;
  firecrawlApiKey?: string;
  firecrawlCostPerCallUsd?: number;
  fetchTimeoutMs?: number;
  minBodyChars?: number;
  userAgent?: string;
}

export interface IngestSourceResult {
  sourceId: string;
  notModified: boolean;
  itemsSeen: number;
  articlesInserted: number;
  duplicatesSkipped: number;
  firecrawlFallbacks: number;
  failed: boolean;
  errorMessage?: string;
  alertSent: boolean;
}

const DEFAULT_USER_AGENT = "NewsPulseOS/2.0 (+https://newspulse.bd; editorial-ingestion)";
const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_MIN_BODY_CHARS = 180;
const DEFAULT_FIRECRAWL_COST_USD = 0.005;
const FAILURE_ALERT_THRESHOLD = 3;

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "ref_url",
  "igshid",
]);

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/g;
const HTML_IMAGE_RE = /<img\b[^>]*>/gi;
const ZERO_WIDTH_RE = /(?:\u200B|\u200C|\u200D|\uFEFF)/g;
const MULTI_SPACE_RE = /\s+/g;

/**
 * Strip tracking parameters (`utm_*`, `fbclid`, `gclid`, etc.), hash fragments,
 * and trailing slashes to produce a deterministic canonical article URL.
 */
export function normalizeCanonicalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.hash = "";

  const keysToDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower)) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

/**
 * Full 64-char lowercase SHA-256 hex digest matching `raw_articles.url_hash`.
 */
export function hashCanonicalUrl(canonicalUrl: string): string {
  return crypto.createHash("sha256").update(canonicalUrl).digest("hex");
}

/**
 * Safely extract plain string from `rss-parser` fields that real-world feeds
 * (e.g., The Daily Star) occasionally parse as `{ _: "...", "$": {...} }`.
 */
function coerceRssString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "_" in value) {
    const inner = (value as { _: unknown })._;
    if (typeof inner === "string") return inner;
  }
  return "";
}

/**
 * Normalize Bangla/English text into Unicode NFC and strip all image tags/markdown
 * image links so ZERO third-party news photography URLs ever persist.
 */
export function sanitizeArticleText(raw: string | unknown): string {
  const str = typeof raw === "string" ? raw : coerceRssString(raw);
  return str
    .replace(MARKDOWN_IMAGE_RE, "")
    .replace(HTML_IMAGE_RE, "")
    .normalize("NFC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
}

/**
 * Detect common client-side JS shell pages that return HTTP 200 without article text.
 */
export function looksLikeJsShell(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    lower.includes("enable javascript") ||
    lower.includes("please turn on javascript") ||
    lower.includes("cf-browser-verification") ||
    (lower.includes("__next_data__") && html.length < 4000)
  );
}

/**
 * Tier 2 — Parse clean main article text via Cheerio (stripping ads, nav, images,
 * related links) + Mozilla Readability. Never extracts `<img>` or `og:image`.
 */
export function extractArticleWithCheerio(
  html: string,
  url: string,
): {
  title: string;
  body_text: string;
  published_at: string | null;
  author: string | null;
} {
  const $ = cheerio.load(html);
  $(
    "script, style, noscript, iframe, svg, img, picture, figure, figcaption, nav, header, footer, aside, form, .advertisement, .ads, .related-news, .social-share, [aria-hidden='true']",
  ).remove();

  const metaTitle =
    $('meta[property="og:title"]').attr("content") ??
    $("h1").first().text() ??
    $("title").first().text() ??
    "";
  const publishedAt =
    $('meta[property="article:published_time"]').attr("content") ??
    $("time[datetime]").first().attr("datetime") ??
    null;
  const author =
    $('meta[name="author"]').attr("content") ?? $('[rel="author"]').first().text().trim() ?? null;

  const cleanedHtml = $.html();
  const dom = new JSDOM(cleanedHtml, { url });
  try {
    const reader = new Readability(dom.window.document);
    const parsed = reader.parse();
    const bodyRaw = parsed?.textContent ?? $("article").text() ?? $("main").text() ?? "";
    const titleRaw = parsed?.title || metaTitle;

    return {
      title: sanitizeArticleText(titleRaw),
      body_text: sanitizeArticleText(bodyRaw),
      published_at: publishedAt ? publishedAt.trim() : null,
      author: author ? sanitizeArticleText(author) : null,
    };
  } finally {
    dom.window.close();
  }
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tier 3 — Invoke Firecrawl `/v1/scrape` (strictly `markdown` + `onlyMainContent: true`)
 * AFTER passing `circuitBreaker.assertWithinDailyBudget(orgId, "firecrawl")`.
 */
export async function scrapeWithFirecrawl(
  url: string,
  orgId: string,
  deps: IngestWorkerDeps,
): Promise<ExtractedArticleText> {
  const apiKey = deps.firecrawlApiKey ?? process.env["FIRECRAWL_API_KEY"] ?? "";
  const apiUrl = (
    deps.firecrawlApiUrl ??
    process.env["FIRECRAWL_API_URL"] ??
    "https://api.firecrawl.dev"
  ).replace(/\/+$/, "");
  const costUsd = deps.firecrawlCostPerCallUsd ?? DEFAULT_FIRECRAWL_COST_USD;

  await deps.circuitBreaker.assertWithinDailyBudget(orgId, "firecrawl", costUsd);

  if (!apiKey) {
    throw new Error("FIRECRAWL_API_KEY is not configured for Tier 3 fallback");
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const res = await fetchWithTimeout(
    fetchFn,
    `${apiUrl}/v1/scrape`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        url,
        formats: ["markdown"],
        onlyMainContent: true,
        maxAge: 3_600_000,
      }),
    },
    timeoutMs,
  );

  if (!res.ok) {
    throw new Error(`Firecrawl /v1/scrape failed (${res.status}) for ${url}`);
  }

  const payload = (await res.json()) as {
    success?: boolean;
    data?: {
      markdown?: string;
      metadata?: {
        title?: string;
        publishedTime?: string;
        published_at?: string;
        author?: string;
      };
    };
  };

  await deps.circuitBreaker.recordSpend(orgId, "firecrawl", costUsd);

  const markdown = payload.data?.markdown ?? "";
  const meta = payload.data?.metadata;
  return {
    title: sanitizeArticleText(meta?.title ?? ""),
    body_text: sanitizeArticleText(markdown),
    published_at: meta?.publishedTime ?? meta?.published_at ?? null,
    author: meta?.author ? sanitizeArticleText(meta.author) : null,
    extraction_method: "FIRECRAWL",
  };
}

/**
 * Resolve full text facts for a single RSS item via Tier 1 -> Tier 2 -> Tier 3 waterfall.
 */
async function resolveArticleWaterfall(
  itemUrl: string,
  rssTitle: string,
  rssBodyText: string,
  rssPublishedAt: string | null,
  orgId: string,
  deps: IngestWorkerDeps,
): Promise<{ extracted: ExtractedArticleText; usedFirecrawl: boolean }> {
  const minBodyChars = deps.minBodyChars ?? DEFAULT_MIN_BODY_CHARS;
  const cleanRssBody = sanitizeArticleText(rssBodyText);
  const cleanRssTitle = sanitizeArticleText(rssTitle);

  // Tier 1 sufficient — zero extra HTTP calls
  if (cleanRssBody.length >= minBodyChars) {
    return {
      extracted: {
        title: cleanRssTitle,
        body_text: cleanRssBody,
        published_at: rssPublishedAt,
        author: null,
        extraction_method: "RSS",
      },
      usedFirecrawl: false,
    };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const userAgent = deps.userAgent ?? DEFAULT_USER_AGENT;

  // Tier 2 — Polite Cheerio + Readability HTML scrape
  try {
    const htmlRes = await fetchWithTimeout(
      fetchFn,
      itemUrl,
      {
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml",
        },
      },
      timeoutMs,
    );

    if (htmlRes.ok && htmlRes.status !== 403 && htmlRes.status !== 429) {
      const html = await htmlRes.text();
      if (!looksLikeJsShell(html)) {
        const cheerioResult = extractArticleWithCheerio(html, itemUrl);
        if (cheerioResult.body_text.length >= minBodyChars) {
          return {
            extracted: {
              title: cheerioResult.title || cleanRssTitle,
              body_text: cheerioResult.body_text,
              published_at: cheerioResult.published_at ?? rssPublishedAt,
              author: cheerioResult.author,
              extraction_method: "CHEERIO",
            },
            usedFirecrawl: false,
          };
        }
      }
    }
  } catch {
    // Fall through to Tier 3 Firecrawl fallback on network error or timeout.
  }

  // Tier 3 — Self-healing Firecrawl /scrape fallback
  const fc = await scrapeWithFirecrawl(itemUrl, orgId, deps);
  return {
    extracted: {
      title: fc.title || cleanRssTitle,
      body_text: fc.body_text,
      published_at: fc.published_at ?? rssPublishedAt,
      author: fc.author,
      extraction_method: "FIRECRAWL",
    },
    usedFirecrawl: true,
  };
}

/**
 * Ingest a single active `news_sources` record using the 3-tier extraction waterfall,
 * strict copyright hygiene (text facts only), NFC Bangla normalization, deduplication,
 * source health tracking, and `cluster-articles` queue fan-out.
 */
export async function ingestNewsSource(
  source: NewsSourceRecord,
  correlationId: string,
  deps: IngestWorkerDeps,
): Promise<IngestSourceResult> {
  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const userAgent = deps.userAgent ?? DEFAULT_USER_AGENT;
  const feedUrl = source.rss_url ?? source.fallback_scrape_url;

  if (!feedUrl) {
    return {
      sourceId: source.id,
      notModified: false,
      itemsSeen: 0,
      articlesInserted: 0,
      duplicatesSkipped: 0,
      firecrawlFallbacks: 0,
      failed: true,
      errorMessage: "Source has neither rss_url nor fallback_scrape_url",
      alertSent: false,
    };
  }

  try {
    const headers: Record<string, string> = {
      "User-Agent": userAgent,
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9",
    };
    const cached = deps.feedCache?.get(source.id);
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    if (cached?.lastModified) headers["If-Modified-Since"] = cached.lastModified;

    const feedRes = await fetchWithTimeout(fetchFn, feedUrl, { method: "GET", headers }, timeoutMs);

    if (feedRes.status === 304) {
      await deps.repo.resetSourceHealth(source.id, source.org_id, new Date().toISOString());
      return {
        sourceId: source.id,
        notModified: true,
        itemsSeen: 0,
        articlesInserted: 0,
        duplicatesSkipped: 0,
        firecrawlFallbacks: 0,
        failed: false,
        alertSent: false,
      };
    }

    if (!feedRes.ok) {
      throw new Error(`RSS fetch failed with HTTP ${feedRes.status} for ${feedUrl}`);
    }

    const etag = feedRes.headers.get("etag");
    const lastModified = feedRes.headers.get("last-modified");
    if (deps.feedCache && (etag || lastModified)) {
      deps.feedCache.set(source.id, {
        ...(etag ? { etag } : {}),
        ...(lastModified ? { lastModified } : {}),
      });
    }

    const xml = await feedRes.text();
    const parser = new Parser({
      customFields: {
        item: ["content:encoded"],
      },
    });
    const feed = await parser.parseString(xml);

    let articlesInserted = 0;
    let duplicatesSkipped = 0;
    let firecrawlFallbacks = 0;

    for (const item of feed.items) {
      const rawLink = coerceRssString(item.link);
      const rawTitle = coerceRssString(item.title);
      if (!rawLink || !rawTitle) continue;

      const canonicalUrl = normalizeCanonicalUrl(rawLink);
      const urlHash = hashCanonicalUrl(canonicalUrl);
      const encoded = coerceRssString(
        (item as unknown as Record<string, unknown>)["content:encoded"],
      );
      const rssRawText =
        encoded || coerceRssString(item.contentSnippet) || coerceRssString(item.content);
      const rssPublishedAt = coerceRssString(item.isoDate) || coerceRssString(item.pubDate) || null;

      // Strip HTML tags from RSS snippet/body (including any <img> tags!)
      const rssBodyClean = cheerio.load(rssRawText).text();

      const { extracted, usedFirecrawl } = await resolveArticleWaterfall(
        canonicalUrl,
        rawTitle,
        rssBodyClean,
        rssPublishedAt,
        source.org_id,
        deps,
      );
      if (usedFirecrawl) {
        firecrawlFallbacks += 1;
      }

      if (extracted.title.length < 2) continue;

      const insertRes = await deps.repo.insertRawArticleIfNew({
        org_id: source.org_id,
        source_id: source.id,
        canonical_url: canonicalUrl,
        url_hash: urlHash,
        title: extracted.title,
        raw_body: extracted.body_text,
        published_at: extracted.published_at,
        language: source.language,
        extraction_method: extracted.extraction_method,
      });

      if (!insertRes.inserted || !insertRes.id) {
        duplicatesSkipped += 1;
        continue;
      }

      articlesInserted += 1;
      await deps.clusterQueue.add(
        "cluster-article",
        {
          org_id: source.org_id,
          raw_article_id: insertRes.id,
          correlation_id: correlationId,
        },
        {
          jobId: makeJobId("cluster", [source.org_id, insertRes.id]),
        },
      );
    }

    await deps.repo.resetSourceHealth(source.id, source.org_id, new Date().toISOString());

    return {
      sourceId: source.id,
      notModified: false,
      itemsSeen: feed.items.length,
      articlesInserted,
      duplicatesSkipped,
      firecrawlFallbacks,
      failed: false,
      alertSent: false,
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const consecutiveFailures = await deps.repo.incrementSourceFailure(source.id, source.org_id);
    let alertSent = false;

    if (consecutiveFailures >= FAILURE_ALERT_THRESHOLD && deps.onSourceFailureAlert) {
      await deps.onSourceFailureAlert({
        orgId: source.org_id,
        sourceId: source.id,
        sourceName: source.name,
        domain: source.domain,
        consecutiveFailures,
        errorMessage,
      });
      alertSent = true;
    }

    return {
      sourceId: source.id,
      notModified: false,
      itemsSeen: 0,
      articlesInserted: 0,
      duplicatesSkipped: 0,
      firecrawlFallbacks: 0,
      failed: true,
      errorMessage,
      alertSent,
    };
  }
}
