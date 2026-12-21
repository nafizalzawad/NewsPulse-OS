import {
  PlatformDisabledError,
  requireHttpsMediaUrl,
  type SocialPublishInput,
  type SocialPublishResult,
  type SocialPublisherAdapter,
} from "./types.js";

export const X_TWEET_MAX_CHARS = 280;
export const DEFAULT_X_API_BASE = "https://api.x.com";
export const DEFAULT_X_MEDIA_UPLOAD_URL = "https://upload.twitter.com/1.1/media/upload.json";
export const X_FEATURE_FLAG_ENV = "ENABLE_X_PUBLISHER";

export interface XPublisherOptions {
  /** Explicitly override `ENABLE_X_PUBLISHER` env flag (defaults to false). */
  enabled?: boolean;
  apiBase?: string;
  mediaUploadUrl?: string;
  fetchFn?: typeof fetch;
}

interface XMediaUploadResponse {
  media_id_string?: string;
  media_id?: number | string;
  error?: string;
}

interface XCreateTweetResponse {
  data?: {
    id?: string;
    text?: string;
  };
  title?: string;
  detail?: string;
}

export function isXPublisherEnabled(options: XPublisherOptions = {}): boolean {
  if (typeof options.enabled === "boolean") {
    return options.enabled;
  }
  return process.env[X_FEATURE_FLAG_ENV]?.trim().toLowerCase() === "true";
}

/**
 * Truncate Bangla/English tweet copy safely by Unicode code point to `<= 280` chars.
 */
export function truncateTweetText(rawText: string, maxChars = X_TWEET_MAX_CHARS): string {
  const clean = rawText.trim().replace(/\s+/g, " ");
  const points = Array.from(clean);
  if (points.length <= maxChars) return clean;
  if (maxChars <= 1) return "…";
  return `${points
    .slice(0, maxChars - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * Phase 2 feature-flagged X publisher (`ENABLE_X_PUBLISHER=false` by default to avoid $200/mo API fees).
 * Uploads `x_split_pane_16_9_v2` via media upload endpoint and posts `<= 280`-char tweet via X API v2.
 */
export async function publishXPost(
  params: {
    accessToken: string;
    text: string;
    imageUrl: string;
  },
  options: XPublisherOptions = {},
): Promise<SocialPublishResult> {
  if (!isXPublisherEnabled(options)) {
    throw new PlatformDisabledError(
      "X",
      X_FEATURE_FLAG_ENV,
      "X publisher is disabled by default during Solo Beta (set ENABLE_X_PUBLISHER=true to enable)",
    );
  }

  const fetchFn = options.fetchFn ?? fetch;
  const apiBase = (options.apiBase ?? DEFAULT_X_API_BASE).replace(/\/+$/, "");
  const mediaUploadUrl = options.mediaUploadUrl ?? DEFAULT_X_MEDIA_UPLOAD_URL;
  const safeImageUrl = requireHttpsMediaUrl(params.imageUrl, "X card image URL");

  // 1. Download rendered `x_split_pane_16_9_v2` binary from R2.
  const imgRes = await fetchFn(safeImageUrl, { method: "GET" });
  if (!imgRes.ok) {
    throw new Error(`Failed to fetch X card image (${imgRes.status}) from ${safeImageUrl}`);
  }
  const imgBytes = new Uint8Array(await imgRes.arrayBuffer());
  const contentType = imgRes.headers.get("content-type") ?? "image/jpeg";

  // 2. Upload media via v1.1 media upload endpoint using base64 form body.
  const uploadBody = new URLSearchParams({
    media_data: Buffer.from(imgBytes).toString("base64"),
    media_category: "tweet_image",
  });
  const uploadRes = await fetchFn(mediaUploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Media-Content-Type": contentType,
    },
    body: uploadBody.toString(),
  });
  const uploadData = (await uploadRes.json()) as XMediaUploadResponse;
  const mediaId =
    uploadData.media_id_string ??
    (uploadData.media_id !== undefined ? String(uploadData.media_id) : undefined);
  if (!uploadRes.ok || !mediaId) {
    throw new Error(
      `X media upload failed (${uploadRes.status}): ${uploadData.error ?? "missing media_id_string"}`,
    );
  }

  // 3. Publish <= 280-char tweet via X API v2.
  const tweetText = truncateTweetText(params.text, X_TWEET_MAX_CHARS);
  const tweetRes = await fetchFn(`${apiBase}/2/tweets`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: tweetText,
      media: {
        media_ids: [mediaId],
      },
    }),
  });
  const tweetData = (await tweetRes.json()) as XCreateTweetResponse;
  const tweetId = tweetData.data?.id;
  if (!tweetRes.ok || !tweetId) {
    throw new Error(
      `X API v2 tweet failed (${tweetRes.status}): ${tweetData.detail ?? tweetData.title ?? "missing tweet id"}`,
    );
  }

  return {
    platform: "X",
    externalPostId: tweetId,
    livePostUrl: `https://x.com/i/web/status/${tweetId}`,
    mediaId,
    rateLimitHintMs: null,
  };
}

export function createXAdapter(options: XPublisherOptions = {}): SocialPublisherAdapter {
  return {
    platform: "X",
    isEnabled: () => isXPublisherEnabled(options),
    publish(input: SocialPublishInput): Promise<SocialPublishResult> {
      return publishXPost(
        {
          accessToken: input.accessToken,
          text: input.caption,
          imageUrl: input.imageUrl,
        },
        options,
      );
    },
  };
}
