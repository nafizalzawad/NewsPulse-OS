import {
  MetaRateLimitError,
  inspectProactiveRateLimitWarning,
  parseMetaRateLimitDelayMs,
} from "../lib/publish-pacer.js";

export const DEFAULT_META_GRAPH_VERSION = "v21.0";
export const DEFAULT_THREADS_GRAPH_BASE = "https://graph.threads.net/v1.0";
export const DEFAULT_CONTAINER_POLL_MAX_ATTEMPTS = 8;
export const DEFAULT_CONTAINER_POLL_INITIAL_DELAY_MS = 1500;

export interface MetaGraphErrorPayload {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
}

export class MetaContainerError extends Error {
  public readonly containerId: string;
  public readonly containerStatus: "ERROR" | "EXPIRED" | "TIMEOUT";
  public readonly code: number | null;
  public readonly errorSubcode: number | null;
  public readonly statusCode: number;

  constructor(params: {
    message: string;
    containerId: string;
    containerStatus: "ERROR" | "EXPIRED" | "TIMEOUT";
    code?: number | null;
    errorSubcode?: number | null;
    statusCode?: number;
  }) {
    super(params.message);
    this.name = "MetaContainerError";
    this.containerId = params.containerId;
    this.containerStatus = params.containerStatus;
    this.code = params.code ?? null;
    this.errorSubcode = params.errorSubcode ?? null;
    this.statusCode = params.statusCode ?? 400;
  }
}

export interface MetaPublisherOptions {
  graphVersion?: string;
  threadsApiBase?: string;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
  maxPollAttempts?: number;
  initialPollDelayMs?: number;
}

export interface MetaPublishResult {
  platform: "FACEBOOK" | "INSTAGRAM" | "THREADS";
  externalPostId: string;
  livePostUrl: string;
  childContainerIds?: string[];
  rateLimitHintMs: number | null;
}

interface GraphJsonResponse {
  id?: string;
  post_id?: string;
  status_code?: string;
  status?: string;
  permalink?: string;
  error?: MetaGraphErrorPayload;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function requireHttpsUrl(rawUrl: string, label: string): string {
  const clean = rawUrl.trim();
  if (!clean.startsWith("https://")) {
    throw new Error(`${label} must be a public https:// URL`);
  }
  return clean;
}

async function graphRequest(params: {
  url: string;
  method: "GET" | "POST";
  body?: URLSearchParams;
  fetchFn: typeof fetch;
  randomFn: () => number;
  allowContainerErrorPayload?: boolean;
}): Promise<{ data: GraphJsonResponse; rateLimitHintMs: number | null }> {
  const res = await params.fetchFn(params.url, {
    method: params.method,
    ...(params.body
      ? {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.body.toString(),
        }
      : {}),
  });

  const rateLimitHintMs = inspectProactiveRateLimitWarning(res.headers, params.randomFn);

  if (res.status === 429) {
    const retryAfterMs = parseMetaRateLimitDelayMs(res.headers, undefined, params.randomFn);
    throw new MetaRateLimitError(
      `Meta Graph HTTP 429 rate limited (retry after ${retryAfterMs}ms)`,
      retryAfterMs,
      429,
    );
  }

  const data = (await res.json()) as GraphJsonResponse;
  const err = data.error;
  // Meta rate limit codes returned inside HTTP 400 responses
  if (err?.code === 4 || err?.code === 17 || err?.code === 32 || err?.code === 613) {
    const retryAfterMs = parseMetaRateLimitDelayMs(res.headers, undefined, params.randomFn);
    throw new MetaRateLimitError(
      `Meta Graph rate limit code=${err.code}: ${err.message ?? "throttled"}`,
      retryAfterMs,
      res.status,
    );
  }
  const statusUpper = (data.status_code ?? data.status ?? "").toUpperCase();
  const isContainerStatusError =
    params.allowContainerErrorPayload === true &&
    res.ok &&
    (statusUpper === "ERROR" || statusUpper === "EXPIRED");

  if (!res.ok || (err && !isContainerStatusError)) {
    throw new Error(
      `Meta Graph error (${res.status}) code=${err?.code ?? "unknown"} subcode=${err?.error_subcode ?? "none"}: ${err?.message ?? "Request failed"}`,
    );
  }

  return { data, rateLimitHintMs };
}

/**
 * Shared 2-step container poller for Instagram & Threads.
 * Exponential backoff with jitter on `IN_PROGRESS`; hard abort on `ERROR` or `EXPIRED`.
 */
export async function pollContainerUntilFinished(params: {
  containerUrl: string;
  containerId: string;
  accessToken: string;
  fetchFn: typeof fetch;
  sleepFn: (ms: number) => Promise<void>;
  randomFn: () => number;
  maxAttempts: number;
  initialDelayMs: number;
}): Promise<number | null> {
  let lastHintMs: number | null = null;

  for (let attempt = 1; attempt <= params.maxAttempts; attempt += 1) {
    const url = `${params.containerUrl}?fields=status_code,status&access_token=${encodeURIComponent(params.accessToken)}`;
    const { data, rateLimitHintMs } = await graphRequest({
      url,
      method: "GET",
      fetchFn: params.fetchFn,
      randomFn: params.randomFn,
      allowContainerErrorPayload: true,
    });
    lastHintMs = rateLimitHintMs ?? lastHintMs;

    const statusCode = (data.status_code ?? data.status ?? "").toUpperCase();
    if (statusCode === "FINISHED" || statusCode === "PUBLISHED") {
      return lastHintMs;
    }

    if (statusCode === "ERROR" || statusCode === "EXPIRED") {
      throw new MetaContainerError({
        message: `Meta container ${params.containerId} ended with status=${statusCode} (subcode=${data.error?.error_subcode ?? "none"})${data.error?.message ? `: ${data.error.message}` : ""}`,
        containerId: params.containerId,
        containerStatus: statusCode,
        code: data.error?.code ?? null,
        errorSubcode: data.error?.error_subcode ?? null,
      });
    }

    if (attempt < params.maxAttempts) {
      const backoff = params.initialDelayMs * Math.pow(2, attempt - 1);
      const jitter = Math.round(backoff * 0.2 * params.randomFn());
      await params.sleepFn(backoff + jitter);
    }
  }

  throw new MetaContainerError({
    message: `Meta container ${params.containerId} timed out after ${params.maxAttempts} polling attempts`,
    containerId: params.containerId,
    containerStatus: "TIMEOUT",
    statusCode: 504,
  });
}

function buildGraphBase(options: MetaPublisherOptions): string {
  const version = options.graphVersion ?? DEFAULT_META_GRAPH_VERSION;
  return `https://graph.facebook.com/${version}`;
}

/**
 * 1. Facebook Page Photo Publisher (`POST /{page_id}/photos`).
 */
export async function publishFacebookPhoto(
  params: {
    pageId: string;
    accessToken: string;
    imageUrl: string;
    caption: string;
  },
  options: MetaPublisherOptions = {},
): Promise<MetaPublishResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const randomFn = options.randomFn ?? Math.random;
  const base = buildGraphBase(options);
  const safeImageUrl = requireHttpsUrl(params.imageUrl, "Facebook photo URL");

  const body = new URLSearchParams({
    url: safeImageUrl,
    caption: params.caption,
    published: "true",
    access_token: params.accessToken,
  });

  const { data, rateLimitHintMs } = await graphRequest({
    url: `${base}/${encodeURIComponent(params.pageId)}/photos`,
    method: "POST",
    body,
    fetchFn,
    randomFn,
  });

  const externalPostId = data.post_id ?? data.id;
  if (!externalPostId) {
    throw new Error("Facebook photo publish response missing post_id/id");
  }

  return {
    platform: "FACEBOOK",
    externalPostId,
    livePostUrl: `https://www.facebook.com/${externalPostId}`,
    rateLimitHintMs,
  };
}

/**
 * 2a. Instagram Single Image 2-Step Container Publisher + Permalink Lookup.
 */
export async function publishInstagramSingle(
  params: {
    igUserId: string;
    accessToken: string;
    imageUrl: string;
    caption: string;
  },
  options: MetaPublisherOptions = {},
): Promise<MetaPublishResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const randomFn = options.randomFn ?? Math.random;
  const base = buildGraphBase(options);
  const safeImageUrl = requireHttpsUrl(params.imageUrl, "Instagram image URL");

  const createRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.igUserId)}/media`,
    method: "POST",
    body: new URLSearchParams({
      image_url: safeImageUrl,
      caption: params.caption,
      access_token: params.accessToken,
    }),
    fetchFn,
    randomFn,
  });
  const containerId = createRes.data.id;
  if (!containerId) {
    throw new Error("Instagram media container response missing id");
  }

  const pollHintMs = await pollContainerUntilFinished({
    containerUrl: `${base}/${encodeURIComponent(containerId)}`,
    containerId,
    accessToken: params.accessToken,
    fetchFn,
    sleepFn,
    randomFn,
    maxAttempts: options.maxPollAttempts ?? DEFAULT_CONTAINER_POLL_MAX_ATTEMPTS,
    initialDelayMs: options.initialPollDelayMs ?? DEFAULT_CONTAINER_POLL_INITIAL_DELAY_MS,
  });

  const publishRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.igUserId)}/media_publish`,
    method: "POST",
    body: new URLSearchParams({
      creation_id: containerId,
      access_token: params.accessToken,
    }),
    fetchFn,
    randomFn,
  });
  const publishedMediaId = publishRes.data.id;
  if (!publishedMediaId) {
    throw new Error("Instagram media_publish response missing id");
  }

  const permalinkRes = await graphRequest({
    url: `${base}/${encodeURIComponent(publishedMediaId)}?fields=permalink&access_token=${encodeURIComponent(params.accessToken)}`,
    method: "GET",
    fetchFn,
    randomFn,
  });
  const livePostUrl = permalinkRes.data.permalink;
  if (!livePostUrl) {
    throw new Error(`Instagram permalink lookup missing permalink for ${publishedMediaId}`);
  }

  return {
    platform: "INSTAGRAM",
    externalPostId: publishedMediaId,
    livePostUrl,
    rateLimitHintMs:
      permalinkRes.rateLimitHintMs ??
      publishRes.rateLimitHintMs ??
      pollHintMs ??
      createRes.rateLimitHintMs,
  };
}

/**
 * 2b. Instagram 4–6 Slide Carousel 2-Step Container Publisher + Permalink Lookup.
 */
export async function publishInstagramCarousel(
  params: {
    igUserId: string;
    accessToken: string;
    imageUrls: readonly string[];
    caption: string;
  },
  options: MetaPublisherOptions = {},
): Promise<MetaPublishResult> {
  if (params.imageUrls.length < 4 || params.imageUrls.length > 6) {
    throw new RangeError(
      `Instagram carousel requires 4 to 6 slides, got ${params.imageUrls.length}`,
    );
  }

  const fetchFn = options.fetchFn ?? fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const randomFn = options.randomFn ?? Math.random;
  const base = buildGraphBase(options);

  // Create child containers sequentially to preserve exact slide ordering (1..N).
  const childContainerIds: string[] = [];
  for (const [idx, slideUrl] of params.imageUrls.entries()) {
    const safeUrl = requireHttpsUrl(slideUrl, `Instagram carousel slide ${idx + 1} URL`);
    const childRes = await graphRequest({
      url: `${base}/${encodeURIComponent(params.igUserId)}/media`,
      method: "POST",
      body: new URLSearchParams({
        is_carousel_item: "true",
        image_url: safeUrl,
        access_token: params.accessToken,
      }),
      fetchFn,
      randomFn,
    });
    if (!childRes.data.id) {
      throw new Error(`Instagram carousel child slide ${idx + 1} missing container id`);
    }
    childContainerIds.push(childRes.data.id);
  }

  const parentRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.igUserId)}/media`,
    method: "POST",
    body: new URLSearchParams({
      media_type: "CAROUSEL",
      children: childContainerIds.join(","),
      caption: params.caption,
      access_token: params.accessToken,
    }),
    fetchFn,
    randomFn,
  });
  const parentContainerId = parentRes.data.id;
  if (!parentContainerId) {
    throw new Error("Instagram carousel parent container missing id");
  }

  const pollHintMs = await pollContainerUntilFinished({
    containerUrl: `${base}/${encodeURIComponent(parentContainerId)}`,
    containerId: parentContainerId,
    accessToken: params.accessToken,
    fetchFn,
    sleepFn,
    randomFn,
    maxAttempts: options.maxPollAttempts ?? DEFAULT_CONTAINER_POLL_MAX_ATTEMPTS,
    initialDelayMs: options.initialPollDelayMs ?? DEFAULT_CONTAINER_POLL_INITIAL_DELAY_MS,
  });

  const publishRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.igUserId)}/media_publish`,
    method: "POST",
    body: new URLSearchParams({
      creation_id: parentContainerId,
      access_token: params.accessToken,
    }),
    fetchFn,
    randomFn,
  });
  const publishedMediaId = publishRes.data.id;
  if (!publishedMediaId) {
    throw new Error("Instagram carousel media_publish response missing id");
  }

  const permalinkRes = await graphRequest({
    url: `${base}/${encodeURIComponent(publishedMediaId)}?fields=permalink&access_token=${encodeURIComponent(params.accessToken)}`,
    method: "GET",
    fetchFn,
    randomFn,
  });
  const livePostUrl = permalinkRes.data.permalink;
  if (!livePostUrl) {
    throw new Error(
      `Instagram carousel permalink lookup missing permalink for ${publishedMediaId}`,
    );
  }

  return {
    platform: "INSTAGRAM",
    externalPostId: publishedMediaId,
    livePostUrl,
    childContainerIds,
    rateLimitHintMs:
      permalinkRes.rateLimitHintMs ??
      publishRes.rateLimitHintMs ??
      pollHintMs ??
      parentRes.rateLimitHintMs,
  };
}

/**
 * 3. Threads API Optional 2-Step Publisher (`/{threads_user_id}/threads` -> `threads_publish`).
 */
export async function publishThreadsPost(
  params: {
    threadsUserId: string;
    accessToken: string;
    text: string;
    imageUrl?: string;
  },
  options: MetaPublisherOptions = {},
): Promise<MetaPublishResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const randomFn = options.randomFn ?? Math.random;
  const base = options.threadsApiBase ?? DEFAULT_THREADS_GRAPH_BASE;

  const createBody = new URLSearchParams({
    media_type: params.imageUrl ? "IMAGE" : "TEXT",
    text: params.text,
    access_token: params.accessToken,
    ...(params.imageUrl
      ? { image_url: requireHttpsUrl(params.imageUrl, "Threads image URL") }
      : {}),
  });

  const createRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.threadsUserId)}/threads`,
    method: "POST",
    body: createBody,
    fetchFn,
    randomFn,
  });
  const containerId = createRes.data.id;
  if (!containerId) {
    throw new Error("Threads media container response missing id");
  }

  const pollHintMs = await pollContainerUntilFinished({
    containerUrl: `${base}/${encodeURIComponent(containerId)}`,
    containerId,
    accessToken: params.accessToken,
    fetchFn,
    sleepFn,
    randomFn,
    maxAttempts: options.maxPollAttempts ?? DEFAULT_CONTAINER_POLL_MAX_ATTEMPTS,
    initialDelayMs: options.initialPollDelayMs ?? DEFAULT_CONTAINER_POLL_INITIAL_DELAY_MS,
  });

  const publishRes = await graphRequest({
    url: `${base}/${encodeURIComponent(params.threadsUserId)}/threads_publish`,
    method: "POST",
    body: new URLSearchParams({
      creation_id: containerId,
      access_token: params.accessToken,
    }),
    fetchFn,
    randomFn,
  });
  const publishedId = publishRes.data.id;
  if (!publishedId) {
    throw new Error("Threads publish response missing id");
  }

  const permalinkRes = await graphRequest({
    url: `${base}/${encodeURIComponent(publishedId)}?fields=permalink&access_token=${encodeURIComponent(params.accessToken)}`,
    method: "GET",
    fetchFn,
    randomFn,
  });

  return {
    platform: "THREADS",
    externalPostId: publishedId,
    livePostUrl: permalinkRes.data.permalink ?? `https://www.threads.net/post/${publishedId}`,
    rateLimitHintMs:
      permalinkRes.rateLimitHintMs ??
      publishRes.rateLimitHintMs ??
      pollHintMs ??
      createRes.rateLimitHintMs,
  };
}
