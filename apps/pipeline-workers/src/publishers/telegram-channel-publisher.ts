import {
  requireHttpsMediaUrl,
  type SocialPublishInput,
  type SocialPublishResult,
  type SocialPublisherAdapter,
} from "./types.js";

export const TELEGRAM_CAPTION_MAX_CHARS = 1024;
export const DEFAULT_TELEGRAM_API_BASE = "https://api.telegram.org";

export interface TelegramChannelPublisherOptions {
  apiBase?: string;
  fetchFn?: typeof fetch;
  defaultChannelUrl?: string;
}

interface TelegramSendPhotoResponse {
  ok: boolean;
  description?: string;
  error_code?: number;
  result?: {
    message_id?: number;
    chat?: {
      id?: number | string;
      username?: string;
    };
  };
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncateCodePoints(text: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  const points = Array.from(text);
  if (points.length <= maxChars) return text;
  if (maxChars <= 1) return "…";
  return `${points
    .slice(0, maxChars - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * Build a concise HTML-escaped Telegram caption strictly `<= 1,024` UTF-16 code units,
 * preserving the trailing source link and channel link without splitting HTML tags/entities.
 */
export function buildTelegramHtmlCaption(params: {
  body: string;
  sourceUrl?: string;
  channelUrl?: string;
  maxChars?: number;
}): string {
  const maxChars = params.maxChars ?? TELEGRAM_CAPTION_MAX_CHARS;
  const linkParts: string[] = [];

  if (params.sourceUrl && params.sourceUrl.trim().startsWith("https://")) {
    const safeSource = escapeTelegramHtml(params.sourceUrl.trim());
    linkParts.push(`<a href="${safeSource}">Source</a>`);
  }
  if (params.channelUrl && params.channelUrl.trim().startsWith("https://")) {
    const safeChannel = escapeTelegramHtml(params.channelUrl.trim());
    linkParts.push(`<a href="${safeChannel}">Channel</a>`);
  }

  const footer = linkParts.length > 0 ? `\n\n${linkParts.join(" · ")}` : "";
  const rawBody = params.body.trim();
  const availableForEscapedBody = maxChars - footer.length;

  if (availableForEscapedBody <= 0) {
    return footer.trim().slice(0, maxChars);
  }

  let escapedBody = escapeTelegramHtml(rawBody);
  if (escapedBody.length <= availableForEscapedBody) {
    return `${escapedBody}${footer}`;
  }

  // Binary-search the largest raw prefix whose HTML-escaped form fits within the remaining budget.
  const rawPoints = Array.from(rawBody);
  let low = 0;
  let high = rawPoints.length;
  let best = "";
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = `${escapeTelegramHtml(truncateCodePoints(rawBody, mid))}`;
    if (candidate.length <= availableForEscapedBody) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  escapedBody = best;
  return `${escapedBody}${footer}`;
}

export function normalizeTelegramChannelUsername(rawUsername: string): string {
  const clean = rawUsername.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{4,}$/.test(clean)) {
    throw new Error(`Invalid Telegram channel username: "${rawUsername}"`);
  }
  return clean;
}

/**
 * Send rendered `telegram_card_16_9_v2` via Telegram Bot API `sendPhoto` and return
 * the canonical `https://t.me/{channel_username}/{message_id}` URL.
 */
export async function publishTelegramChannelPhoto(
  params: {
    botToken: string;
    chatId: string;
    channelUsername?: string;
    imageUrl: string;
    caption: string;
    sourceUrl?: string;
    channelUrl?: string;
  },
  options: TelegramChannelPublisherOptions = {},
): Promise<SocialPublishResult> {
  if (!params.botToken.trim()) {
    throw new Error("Telegram bot token is required");
  }
  const safeImageUrl = requireHttpsMediaUrl(params.imageUrl, "Telegram card image URL");
  const apiBase = (options.apiBase ?? DEFAULT_TELEGRAM_API_BASE).replace(/\/+$/, "");
  const fetchFn = options.fetchFn ?? fetch;

  const resolvedChannelUrl = params.channelUrl ?? options.defaultChannelUrl;
  const htmlCaption = buildTelegramHtmlCaption({
    body: params.caption,
    ...(params.sourceUrl !== undefined ? { sourceUrl: params.sourceUrl } : {}),
    ...(resolvedChannelUrl !== undefined ? { channelUrl: resolvedChannelUrl } : {}),
  });

  const url = `${apiBase}/bot${encodeURIComponent(params.botToken)}/sendPhoto`;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: params.chatId,
      photo: safeImageUrl,
      caption: htmlCaption,
      parse_mode: "HTML",
    }),
  });

  const data = (await res.json()) as TelegramSendPhotoResponse;
  if (!res.ok || !data.ok || typeof data.result?.message_id !== "number") {
    throw new Error(
      `Telegram sendPhoto failed (${res.status}) code=${data.error_code ?? "unknown"}: ${data.description ?? "Unknown error"}`,
    );
  }

  const messageId = data.result.message_id;
  const usernameFromResponse = data.result.chat?.username;
  const usernameFromChatId = params.chatId.trim().startsWith("@") ? params.chatId : undefined;
  const rawUsername = params.channelUsername ?? usernameFromResponse ?? usernameFromChatId;

  if (!rawUsername) {
    throw new Error(
      "Telegram channel_username is required to build canonical https://t.me/{channel_username}/{message_id} URL",
    );
  }

  const channelUsername = normalizeTelegramChannelUsername(rawUsername);
  return {
    platform: "TELEGRAM",
    externalPostId: String(messageId),
    livePostUrl: `https://t.me/${channelUsername}/${messageId}`,
    rateLimitHintMs: null,
  };
}

export function createTelegramChannelAdapter(
  options: TelegramChannelPublisherOptions = {},
): SocialPublisherAdapter {
  return {
    platform: "TELEGRAM",
    isEnabled: () => true,
    publish(input: SocialPublishInput): Promise<SocialPublishResult> {
      return publishTelegramChannelPhoto(
        {
          botToken: input.accessToken,
          chatId: input.externalAccountId,
          imageUrl: input.imageUrl,
          caption: input.caption,
          ...(input.channelUsername !== undefined
            ? { channelUsername: input.channelUsername }
            : {}),
          ...(input.sourceUrl !== undefined ? { sourceUrl: input.sourceUrl } : {}),
          ...(input.channelUrl !== undefined ? { channelUrl: input.channelUrl } : {}),
        },
        options,
      );
    },
  };
}
