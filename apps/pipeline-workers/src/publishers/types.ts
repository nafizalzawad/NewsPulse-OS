export type SocialPublisherPlatform =
  "FACEBOOK" | "INSTAGRAM" | "THREADS" | "TELEGRAM" | "LINKEDIN" | "X";

export interface SocialPublishInput {
  /** Platform-specific account ID (Page ID, IG User ID, Telegram chat/channel ID, LinkedIn org ID, X user ID). */
  externalAccountId: string;
  /** Secret access/bot token (never logged). */
  accessToken: string;
  /** Primary post copy or caption. */
  caption: string;
  /** Primary rendered HTTPS R2 image URL. */
  imageUrl: string;
  /** Optional ordered carousel image URLs (e.g., Instagram 4-6 slides). */
  carouselImageUrls?: readonly string[];
  /** Optional canonical source URL (Telegram HTML link / citations). */
  sourceUrl?: string;
  /** Optional Telegram channel username without leading `@` for canonical `https://t.me/{username}/{message_id}`. */
  channelUsername?: string;
  /** Optional public channel URL appended in Telegram captions. */
  channelUrl?: string;
  /** Optional rendered multi-page PDF HTTPS URL (LinkedIn Executive Briefing PDF Carousel). */
  pdfDocumentUrl?: string;
  /** Optional document title used for LinkedIn PDF posts. */
  documentTitle?: string;
  /** Optional render adapter identifier (e.g. `telegram_card_16_9_v2`, `x_split_pane_16_9_v2`). */
  adapterId?: string;
}

export interface SocialPublishResult {
  platform: SocialPublisherPlatform;
  externalPostId: string;
  livePostUrl: string;
  rateLimitHintMs: number | null;
  childContainerIds?: string[];
  mediaId?: string;
}

export interface SocialPublisherAdapter {
  readonly platform: SocialPublisherPlatform;
  readonly isEnabled: () => boolean;
  publish(input: SocialPublishInput): Promise<SocialPublishResult>;
}

export class PlatformDisabledError extends Error {
  public readonly platform: SocialPublisherPlatform;
  public readonly featureFlag: string;

  constructor(platform: SocialPublisherPlatform, featureFlag: string, reason?: string) {
    super(
      reason ??
        `Publisher for platform ${platform} is disabled (set ${featureFlag}=true to enable)`,
    );
    this.name = "PlatformDisabledError";
    this.platform = platform;
    this.featureFlag = featureFlag;
  }
}

export function requireHttpsMediaUrl(rawUrl: string, label: string): string {
  const clean = rawUrl.trim();
  if (!clean.startsWith("https://")) {
    throw new Error(`${label} must be a public https:// URL`);
  }
  return clean;
}
