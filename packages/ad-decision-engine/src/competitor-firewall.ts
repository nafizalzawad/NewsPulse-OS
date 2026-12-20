import type { AdFlightCandidate } from "./types.js";

export interface CollisionStoryCluster {
  canonical_headline: string;
  extracted_entities?: readonly string[];
  merged_facts_jsonb?: unknown;
}

export interface BlockedFlightAudit {
  flightId: string;
  advertiserName: string;
  matchedKeyword: string;
}

export interface CompetitorFirewallResult {
  eligibleFlights: AdFlightCandidate[];
  blockedFlights: BlockedFlightAudit[];
}

const ZERO_WIDTH_AND_INVISIBLE_RE = /(?:\u200B|\u200C|\u200D|\u200E|\u200F|\u2060|\uFEFF|\u00AD)/g;
const PUNCTUATION_TO_SPACE_RE = /[-–—‑'’"“”‘`.,;:!?()[\]{}/\\|।॥]+/g;
const MULTI_SPACE_RE = /\s+/g;
const BANGLA_CHAR_RE = /[\u0980-\u09FF]/;

// Common Bangla possessive / case / particle suffixes appended directly to a brand noun:
// ের (\u09C7\u09B0), র, কে, তে, য়, য়ে, ও, সহ, দের, ই, টি, টা
const BANGLA_SUFFIX_GROUP =
  "(?:\\u09C7\\u09B0|\\u09B0|\\u0995\\u09C7|\\u09A4\\u09C7|\\u09AF\\u09BC\\u09C7|\\u09AF\\u09BC|\\u0993|\\u09B8\\u09B9|\\u09A6\\u09C7\\u09B0|\\u0987|\\u099F\\u09BF|\\u099F\\u09BE)";

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normalize English and Bangla text for boundary-safe competitor collision detection:
 * - Unicode NFC normalization
 * - Strip zero-width joiners/non-joiners/BOM/soft hyphens
 * - Lowercase Latin letters
 * - Normalize hyphens, apostrophes, dashes, and Bangla/Latin punctuation to spaces (`নগদ-এর` -> `নগদ এর`)
 */
export function normalizeForCollisionMatch(text: string): string {
  return text
    .normalize("NFC")
    .replace(ZERO_WIDTH_AND_INVISIBLE_RE, "")
    .toLowerCase()
    .replace(PUNCTUATION_TO_SPACE_RE, " ")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
}

function collectLeafStrings(value: unknown, out: string[]): void {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    if (value.trim().length > 0) out.push(value);
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    out.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectLeafStrings(item, out);
    }
    return;
  }
  if (typeof value === "object") {
    for (const val of Object.values(value as Record<string, unknown>)) {
      collectLeafStrings(val, out);
    }
  }
}

/**
 * Flatten `canonical_headline`, `extracted_entities[]`, and nested `merged_facts_jsonb`
 * into a single string for competitor collision scanning.
 */
export function flattenStoryClusterText(cluster: CollisionStoryCluster): string {
  const parts: string[] = [cluster.canonical_headline];
  if (cluster.extracted_entities) {
    for (const entity of cluster.extracted_entities) {
      if (entity.trim().length > 0) parts.push(entity);
    }
  }
  if (cluster.merged_facts_jsonb !== undefined) {
    collectLeafStrings(cluster.merged_facts_jsonb, parts);
  }
  return parts.join(" ");
}

/**
 * Boundary-safe bilingual keyword matching:
 * - English: `\bkeyword\b` so `"Robi"` matches `"Robi Axiata"` and `"Robi's"`, never `"microbiology"`.
 * - Bangla: start boundary + optional possessive/case suffixes so `"নগদ"` catches
 *   `"নগদ"`, `"নগদের"`, `"নগদ-এর"`, `"নগদকে"`, and `"নগদসহ"` without matching unrelated substrings.
 */
export function matchesCompetitorKeyword(normalizedText: string, rawKeyword: string): boolean {
  const kw = normalizeForCollisionMatch(rawKeyword);
  if (kw.length === 0 || normalizedText.length === 0) return false;

  const escaped = escapeRegex(kw);
  if (BANGLA_CHAR_RE.test(kw)) {
    const bnPattern = new RegExp(`(?:^|\\s)${escaped}${BANGLA_SUFFIX_GROUP}?(?=$|\\s)`, "u");
    return bnPattern.test(normalizedText);
  }

  const enPattern = new RegExp(`\\b${escaped}\\b`, "i");
  return enPattern.test(normalizedText);
}

/**
 * Step 4 — Bilingual Competitor Collision Firewall.
 * Blocks only the colliding advertiser's flights (leaving non-competing advertisers eligible)
 * and returns a structured audit list for the Ad-Ops dashboard.
 */
export function applyCompetitorFirewall(
  flights: readonly AdFlightCandidate[],
  storySource: string | CollisionStoryCluster,
): CompetitorFirewallResult {
  const combinedRaw =
    typeof storySource === "string" ? storySource : flattenStoryClusterText(storySource);
  const normalizedStory = normalizeForCollisionMatch(combinedRaw);

  const eligibleFlights: AdFlightCandidate[] = [];
  const blockedFlights: BlockedFlightAudit[] = [];

  for (const flight of flights) {
    const allKeywords = [
      ...flight.advertiser.competitor_block_keywords,
      ...flight.advertiser.competitor_block_keywords_bn,
    ];

    let matchedKeyword: string | null = null;
    for (const kw of allKeywords) {
      if (matchesCompetitorKeyword(normalizedStory, kw)) {
        matchedKeyword = kw;
        break;
      }
    }

    if (matchedKeyword !== null) {
      blockedFlights.push({
        flightId: flight.id,
        advertiserName: flight.advertiser.client_name,
        matchedKeyword,
      });
    } else {
      eligibleFlights.push(flight);
    }
  }

  return { eligibleFlights, blockedFlights };
}
