import { createLinkedInAdapter, type LinkedInPublisherOptions } from "./linkedin-publisher.js";
import {
  publishFacebookPhoto,
  publishInstagramCarousel,
  publishInstagramSingle,
  publishThreadsPost,
  type MetaPublisherOptions,
} from "./meta-publisher.js";
import {
  createTelegramChannelAdapter,
  type TelegramChannelPublisherOptions,
} from "./telegram-channel-publisher.js";
import {
  PlatformDisabledError,
  type SocialPublishInput,
  type SocialPublishResult,
  type SocialPublisherAdapter,
  type SocialPublisherPlatform,
} from "./types.js";
import { createXAdapter, X_FEATURE_FLAG_ENV, type XPublisherOptions } from "./x-publisher.js";

export interface PublisherRegistryConfig {
  metaOptions?: MetaPublisherOptions;
  telegramOptions?: TelegramChannelPublisherOptions;
  linkedInOptions?: LinkedInPublisherOptions;
  xOptions?: XPublisherOptions;
}

export function normalizePublisherPlatform(rawPlatform: string): SocialPublisherPlatform {
  const low = rawPlatform.trim().toLowerCase();
  if (low === "telegram" || low.startsWith("telegram_") || low.startsWith("tg_")) {
    return "TELEGRAM";
  }
  if (low === "linkedin" || low.startsWith("li_") || low.startsWith("linkedin_")) {
    return "LINKEDIN";
  }
  if (low === "x" || low === "twitter" || low.startsWith("x_") || low.startsWith("twitter_")) {
    return "X";
  }
  if (low === "facebook" || low.startsWith("fb_") || low.includes("facebook")) {
    return "FACEBOOK";
  }
  if (low === "threads" || low.includes("thread")) {
    return "THREADS";
  }
  if (low === "instagram" || low.startsWith("ig_") || low.includes("instagram")) {
    return "INSTAGRAM";
  }
  throw new Error(`Unsupported social publish platform: "${rawPlatform}"`);
}

function createMetaAdapters(
  options: MetaPublisherOptions = {},
): Pick<
  Record<SocialPublisherPlatform, SocialPublisherAdapter>,
  "FACEBOOK" | "INSTAGRAM" | "THREADS"
> {
  return {
    FACEBOOK: {
      platform: "FACEBOOK",
      isEnabled: () => true,
      publish: (input: SocialPublishInput): Promise<SocialPublishResult> =>
        publishFacebookPhoto(
          {
            pageId: input.externalAccountId,
            accessToken: input.accessToken,
            imageUrl: input.imageUrl,
            caption: input.caption,
          },
          options,
        ),
    },
    INSTAGRAM: {
      platform: "INSTAGRAM",
      isEnabled: () => true,
      publish: (input: SocialPublishInput): Promise<SocialPublishResult> =>
        input.carouselImageUrls && input.carouselImageUrls.length >= 4
          ? publishInstagramCarousel(
              {
                igUserId: input.externalAccountId,
                accessToken: input.accessToken,
                imageUrls: input.carouselImageUrls,
                caption: input.caption,
              },
              options,
            )
          : publishInstagramSingle(
              {
                igUserId: input.externalAccountId,
                accessToken: input.accessToken,
                imageUrl: input.imageUrl,
                caption: input.caption,
              },
              options,
            ),
    },
    THREADS: {
      platform: "THREADS",
      isEnabled: () => true,
      publish: (input: SocialPublishInput): Promise<SocialPublishResult> =>
        publishThreadsPost(
          {
            threadsUserId: input.externalAccountId,
            accessToken: input.accessToken,
            text: input.caption,
            imageUrl: input.imageUrl,
          },
          options,
        ),
    },
  };
}

export function createPublisherRegistry(
  config: PublisherRegistryConfig = {},
): Readonly<Record<SocialPublisherPlatform, SocialPublisherAdapter>> {
  const meta = createMetaAdapters(config.metaOptions);
  return {
    ...meta,
    TELEGRAM: createTelegramChannelAdapter(config.telegramOptions),
    LINKEDIN: createLinkedInAdapter(config.linkedInOptions),
    X: createXAdapter(config.xOptions),
  };
}

/**
 * Resolve the typed `SocialPublisherAdapter` for a `publish-social` job platform string.
 * Fails cleanly with `PlatformDisabledError` if the platform is gated off by feature flag.
 */
export function resolvePublisherAdapter(
  rawPlatform: string,
  config: PublisherRegistryConfig = {},
): SocialPublisherAdapter {
  const platform = normalizePublisherPlatform(rawPlatform);
  const registry = createPublisherRegistry(config);
  const adapter = registry[platform];
  if (!adapter.isEnabled()) {
    const flag = platform === "X" ? X_FEATURE_FLAG_ENV : `ENABLE_${platform}_PUBLISHER`;
    throw new PlatformDisabledError(platform, flag);
  }
  return adapter;
}
