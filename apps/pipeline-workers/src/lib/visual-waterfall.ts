import type { AssetLicenseTier } from "@newspulse/shared-contracts";

/** Portrait-safe upper-center default so heads/buildings stay clear of bottom scrims. */
export const DEFAULT_PORTRAIT_FOCAL_POINT = { x: 0.5, y: 0.35 } as const;

export const TYPOGRAPHIC_FALLBACK_SENTINEL_URL =
  "https://assets.newspulse.internal/typographic-fallback.svg";

/** Hard ban on scraped news portal image hosts (Law #6). */
export const BANNED_NEWS_SCRAPE_DOMAINS: readonly string[] = [
  "prothomalo.com",
  "thedailystar.net",
  "tbsnews.net",
  "dhakatribune.com",
  "bdnews24.com",
  "bonikbarta.net",
  "somoynews.tv",
  "thefinancialexpress.com.bd",
];

export type WaterfallTier =
  | "TIER_1_OWNED_LIBRARY"
  | "TIER_2_CLEARED_PRESS_CC"
  | "TIER_3_LICENSED_STOCK"
  | "TIER_4_TYPOGRAPHIC";

export interface VisualAssetRecord {
  id: string;
  org_id: string;
  r2_url: string;
  license_tier: "TIER_1_OWNED_LIBRARY" | "PRESS_RELEASE_VERIFIED" | "CC_VERIFIED" | "LICENSED_WIRE";
  source_attribution: string | null;
  tags: string[];
  focal_x?: number | null;
  focal_y?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface StockApiCandidate {
  url: string;
  provider: "UNSPLASH" | "PEXELS";
  source_attribution: string;
  alt_text: string;
  focal_x?: number;
  focal_y?: number;
}

export interface VisualWaterfallInput {
  orgId: string;
  category: string;
  tags: readonly string[];
  altTextFallback: string;
  /** Gates Tier 3 generic stock away from named Bangladeshi politicians or local breaking incidents. */
  isSpecificLocalPersonOrIncident?: boolean;
}

export interface VisualWaterfallDeps {
  searchOwnedLibrary: (orgId: string, tags: readonly string[]) => Promise<VisualAssetRecord[]>;
  searchClearedPressOrCc: (orgId: string, tags: readonly string[]) => Promise<VisualAssetRecord[]>;
  searchStockApi?: (tags: readonly string[], category: string) => Promise<StockApiCandidate | null>;
}

export interface ResolvedVisualAsset {
  tier: WaterfallTier;
  asset_id: string | null;
  background_image_url: string | null;
  focal_point: { x: number; y: number };
  asset_license_tier: AssetLicenseTier;
  source_attribution: string | null;
  alt_text: string;
  typographic_fallback: boolean;
}

export function clampFocalPoint(
  focalX?: number | null,
  focalY?: number | null,
): { x: number; y: number } {
  const x =
    typeof focalX === "number" && Number.isFinite(focalX)
      ? Math.max(0, Math.min(1, focalX))
      : DEFAULT_PORTRAIT_FOCAL_POINT.x;
  const y =
    typeof focalY === "number" && Number.isFinite(focalY)
      ? Math.max(0, Math.min(1, focalY))
      : DEFAULT_PORTRAIT_FOCAL_POINT.y;
  return { x, y };
}

export function isBannedNewsScrapeUrl(rawUrl: string): boolean {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return true;
  }
  return BANNED_NEWS_SCRAPE_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

function scoreTagOverlap(assetTags: readonly string[], queryTags: readonly string[]): number {
  if (queryTags.length === 0 || assetTags.length === 0) return 0;
  const assetSet = new Set(assetTags.map((t) => t.normalize("NFC").trim().toLowerCase()));
  let score = 0;
  for (const tag of queryTags) {
    if (assetSet.has(tag.normalize("NFC").trim().toLowerCase())) {
      score += 1;
    }
  }
  return score;
}

function pickBestCandidate(
  candidates: readonly VisualAssetRecord[],
  queryTags: readonly string[],
  requireAttribution: boolean,
): VisualAssetRecord | null {
  let best: VisualAssetRecord | null = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    if (!candidate.r2_url.startsWith("https://")) continue;
    if (isBannedNewsScrapeUrl(candidate.r2_url)) continue;
    if (requireAttribution && !(candidate.source_attribution ?? "").trim()) continue;

    const score = scoreTagOverlap(candidate.tags, queryTags);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

function mapDbLicenseTier(tier: VisualAssetRecord["license_tier"]): AssetLicenseTier {
  switch (tier) {
    case "TIER_1_OWNED_LIBRARY":
      return "OWNED_ORIGINAL";
    case "PRESS_RELEASE_VERIFIED":
      return "PRESS_RELEASE_VERIFIED";
    case "CC_VERIFIED":
      return "CC_VERIFIED";
    case "LICENSED_WIRE":
      return "LICENSED_WIRE";
  }
}

/**
 * 4-Tier Copyright-Safe Visual Asset Waterfall (Law #6):
 * 1. Owned Evergreen Library (`TIER_1_OWNED_LIBRARY`)
 * 2. Cleared Official Press Kits / Government / Wikimedia CC0/CC-BY (attribution required)
 * 3. Licensed Stock API (Unsplash/Pexels) gated away from CRISIS & named local incidents
 * 4. Pure Typographic Editorial Data Card (`background_image_url: null`)
 */
export async function resolveVisualAssetWaterfall(
  input: VisualWaterfallInput,
  deps: VisualWaterfallDeps,
): Promise<ResolvedVisualAsset> {
  // Tier 1: Owned Evergreen Library
  const owned = await deps.searchOwnedLibrary(input.orgId, input.tags);
  const ownedMatch = pickBestCandidate(
    owned.filter((a) => a.license_tier === "TIER_1_OWNED_LIBRARY"),
    input.tags,
    false,
  );
  if (ownedMatch) {
    return {
      tier: "TIER_1_OWNED_LIBRARY",
      asset_id: ownedMatch.id,
      background_image_url: ownedMatch.r2_url,
      focal_point: clampFocalPoint(ownedMatch.focal_x, ownedMatch.focal_y),
      asset_license_tier: mapDbLicenseTier(ownedMatch.license_tier),
      source_attribution: ownedMatch.source_attribution ?? "NewsPulse Owned Archive",
      alt_text: input.altTextFallback.slice(0, 240),
      typographic_fallback: false,
    };
  }

  // Tier 2: Cleared Press Kits / Government / Wikimedia CC0/CC-BY (mandatory attribution)
  const cleared = await deps.searchClearedPressOrCc(input.orgId, input.tags);
  const clearedMatch = pickBestCandidate(
    cleared.filter(
      (a) => a.license_tier === "PRESS_RELEASE_VERIFIED" || a.license_tier === "CC_VERIFIED",
    ),
    input.tags,
    true,
  );
  if (clearedMatch) {
    return {
      tier: "TIER_2_CLEARED_PRESS_CC",
      asset_id: clearedMatch.id,
      background_image_url: clearedMatch.r2_url,
      focal_point: clampFocalPoint(clearedMatch.focal_x, clearedMatch.focal_y),
      asset_license_tier: mapDbLicenseTier(clearedMatch.license_tier),
      source_attribution: clearedMatch.source_attribution,
      alt_text: input.altTextFallback.slice(0, 240),
      typographic_fallback: false,
    };
  }

  // Tier 3: Optional Licensed Stock API (strictly gated away from CRISIS & local breaking/politicians)
  const categoryUpper = input.category.trim().toUpperCase();
  const stockAllowed =
    deps.searchStockApi !== undefined &&
    categoryUpper !== "CRISIS" &&
    input.isSpecificLocalPersonOrIncident !== true;

  if (stockAllowed && deps.searchStockApi) {
    const stock = await deps.searchStockApi(input.tags, categoryUpper);
    if (
      stock &&
      stock.url.startsWith("https://") &&
      !isBannedNewsScrapeUrl(stock.url) &&
      stock.source_attribution.trim().length > 0
    ) {
      return {
        tier: "TIER_3_LICENSED_STOCK",
        asset_id: null,
        background_image_url: stock.url,
        focal_point: clampFocalPoint(stock.focal_x, stock.focal_y),
        asset_license_tier: "LICENSED_WIRE",
        source_attribution: stock.source_attribution.trim(),
        alt_text: (stock.alt_text || input.altTextFallback).slice(0, 240),
        typographic_fallback: false,
      };
    }
  }

  // Tier 4: Pure Typographic Editorial Data Card (zero copyright risk)
  return {
    tier: "TIER_4_TYPOGRAPHIC",
    asset_id: null,
    background_image_url: null,
    focal_point: { ...DEFAULT_PORTRAIT_FOCAL_POINT },
    asset_license_tier: "OWNED_ORIGINAL",
    source_attribution: null,
    alt_text: input.altTextFallback.slice(0, 240),
    typographic_fallback: true,
  };
}
