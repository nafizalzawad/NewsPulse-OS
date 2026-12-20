import type { EditorialPayload } from "@newspulse/shared-contracts";
import type { ExtractedFactsBundle } from "./fact-extractor.js";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";
const ASCII_DIGITS = "0123456789";

export interface ExtractedQuantity {
  raw: string;
  currency: "BDT" | "USD" | null;
  value: string;
  unit: "%" | "bps" | "crore" | "lakh" | "thousand" | "billion" | "million" | null;
  /** Canonical comparison key (e.g. `BDT:500:crore`, `10:%`, `50:bps`, `7`). */
  canonical: string;
}

export interface NumericMismatch {
  field: string;
  draftValue: string;
  canonicalDraft: string;
  sourceValues: string[];
}

export interface NumericGuardResult {
  numeric_fidelity_passed: boolean;
  extracted_source_numbers: string[];
  extracted_draft_numbers: string[];
  mismatches: NumericMismatch[];
  unattributed_quotes: string[];
}

/**
 * Convert Bangla Unicode numerals (`০-৯`) to ASCII (`0-9`) with NFC normalization.
 */
export function banglaToAsciiDigits(input: string): string {
  const nfc = input.normalize("NFC");
  let out = "";
  for (const ch of nfc) {
    const idx = BANGLA_DIGITS.indexOf(ch);
    out += idx >= 0 ? (ASCII_DIGITS[idx] ?? ch) : ch;
  }
  return out;
}

/**
 * Convert ASCII numerals (`0-9`) to Bangla Unicode numerals (`০-৯`).
 */
export function asciiToBanglaDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const idx = ASCII_DIGITS.indexOf(ch);
    out += idx >= 0 ? (BANGLA_DIGITS[idx] ?? ch) : ch;
  }
  return out;
}

function normalizeCurrency(token: string | undefined): "BDT" | "USD" | null {
  if (!token) return null;
  const low = token.trim().toLowerCase();
  if (low === "৳" || low === "bdt" || low === "tk" || low === "টাকা" || low === "taka") {
    return "BDT";
  }
  if (low === "$" || low === "usd" || low === "dollar" || low === "ডলার") {
    return "USD";
  }
  return null;
}

function normalizeUnit(token: string | undefined): ExtractedQuantity["unit"] {
  if (!token) return null;
  const low = token.trim().toLowerCase().replace(/\s+/g, " ");
  if (low === "%" || low === "শতাংশ" || low === "percent" || low === "pct") return "%";
  if (
    low === "bps" ||
    low === "bp" ||
    low === "basis point" ||
    low === "basis points" ||
    low === "বিপিএস" ||
    low === "বেসিস পয়েন্ট" ||
    low === "বেসিস পয়েন্ট"
  ) {
    return "bps";
  }
  if (low === "কোটি" || low === "crore" || low === "cr") return "crore";
  if (low === "লাখ" || low === "লক্ষ" || low === "lakh" || low === "lac") return "lakh";
  if (low === "হাজার" || low === "thousand") return "thousand";
  if (low === "বিলিয়ন" || low === "বিলিয়ন" || low === "billion") return "billion";
  if (low === "মিলিয়ন" || low === "মিলিয়ন" || low === "million") return "million";
  return null;
}

function normalizeNumericString(rawNum: string): string {
  const noCommas = rawNum.replace(/,/g, "");
  const num = Number(noCommas);
  if (!Number.isFinite(num)) return noCommas;
  return String(num);
}

function formatCanonical(
  currency: ExtractedQuantity["currency"],
  value: string,
  unit: ExtractedQuantity["unit"],
): string {
  const parts: string[] = [];
  if (currency) parts.push(currency);
  parts.push(value);
  if (unit) parts.push(unit);
  return parts.join(":");
}

/**
 * Matches optional currency prefix (`৳`, `BDT`, `$`, `USD`, `Tk`), numeric value,
 * optional scale/unit (`%`, `শতাংশ`, `bps`, `বেসিস পয়েন্ট`, `কোটি`, `লাখ`, etc.),
 * and optional trailing currency (`টাকা`, `taka`, `BDT`, `ডলার`, `USD`).
 *
 * Also avoids matching inside words like `FY27` unless separated cleanly, while preserving
 * `৳৫০০ কোটি`, `10%`, `১০ শতাংশ`, `50 bps`, `৫০ বেসিস পয়েন্ট`, `$25.4 billion`, and `2026-12-20`.
 */
const QUANTITY_REGEX =
  /(৳|\$|\bBDT\b|\bUSD\b|\bTk\.?\s*)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(%|শতাংশ|percent\b|pct\b|bps\b|bp\b|basis\s+points?\b|বিপিএস|বেসিস\s+পয়েন্ট|বেসিস\s+পয়েন্ট|কোটি|crore\b|cr\b|লাখ|লক্ষ|lakh\b|lac\b|হাজার|thousand\b|বিলিয়ন|বিলিয়ন|billion\b|মিলিয়ন|মিলিয়ন|million\b)?\s*(টাকা|taka\b|BDT\b|ডলার|USD\b)?/gi;

/**
 * Extract normalized quantities from any Bangla, English, or bilingual text.
 */
export function extractQuantities(text: string): ExtractedQuantity[] {
  const normalized = banglaToAsciiDigits(text);
  const results: ExtractedQuantity[] = [];

  for (const match of normalized.matchAll(QUANTITY_REGEX)) {
    const raw = (match[0] ?? "").trim();
    const prefixCurr = normalizeCurrency(match[1]);
    const rawNum = match[2];
    if (!rawNum) continue;

    const unit = normalizeUnit(match[3]);
    const suffixCurr = normalizeCurrency(match[4]);
    const currency = prefixCurr ?? suffixCurr;
    const value = normalizeNumericString(rawNum);

    // Ignore trailing date/hyphen noise like standalone year parts only when raw is empty
    if (!raw) continue;

    results.push({
      raw,
      currency,
      value,
      unit,
      canonical: formatCanonical(currency, value, unit),
    });
  }

  return results;
}

const QUOTE_REGEX = /["“]([^"”]{12,300})["”]/g;

/**
 * Deterministic check for quoted segments in editorial copy that do not appear in source facts.
 */
export function detectUnattributedQuotes(
  draftTexts: readonly string[],
  sourceCorpus: string,
): string[] {
  const normSource = banglaToAsciiDigits(sourceCorpus).toLowerCase().replace(/\s+/g, " ");
  const flagged = new Set<string>();

  for (const text of draftTexts) {
    for (const match of text.matchAll(QUOTE_REGEX)) {
      const quote = (match[1] ?? "").normalize("NFC").trim();
      if (!quote) continue;
      const normQuote = banglaToAsciiDigits(quote).toLowerCase().replace(/\s+/g, " ");
      if (!normSource.includes(normQuote)) {
        flagged.add(quote);
      }
    }
  }

  return Array.from(flagged);
}

/**
 * Check whether a draft quantity is strictly grounded in the source quantity set.
 * - If draft specifies a currency or unit (`10:%`, `50:bps`, `BDT:500:crore`), require exact
 *   matching value AND unit (and currency if source also specifies one; never allow `50:bps`
 *   to match `5:%`, or `BDT:50:crore` to match `BDT:500:crore`).
 * - If draft specifies a bare number (e.g. `7`), match the same numeric value in source.
 */
function isQuantityGrounded(
  draftQty: ExtractedQuantity,
  sourceQuantities: readonly ExtractedQuantity[],
): boolean {
  for (const src of sourceQuantities) {
    if (src.value !== draftQty.value) continue;

    if (draftQty.unit !== null || draftQty.currency !== null) {
      const unitMatches = draftQty.unit === src.unit;
      const currencyMatches =
        draftQty.currency === null || src.currency === null || draftQty.currency === src.currency;
      if (unitMatches && currencyMatches) {
        return true;
      }
      continue;
    }

    // Bare number in draft matches exact same numeric value in source
    return true;
  }
  return false;
}

/**
 * Pass A — Deterministic Programmatic Numeric & Quote Guard.
 * Compares every quantity in `EditorialPayload` against `story_cluster.merged_facts_jsonb`
 * and `extracted_numbers[]`, treating Bangla (`০-৯`) and ASCII (`0-9`) numerals identically.
 */
export function runNumericAndQuoteGuard(params: {
  draft: EditorialPayload;
  mergedFacts: ExtractedFactsBundle;
  sourceExtractedNumbers?: readonly string[];
  canonicalHeadline?: string;
}): NumericGuardResult {
  const sourceTexts: string[] = [
    params.canonicalHeadline ?? params.mergedFacts.canonical_headline,
    ...params.mergedFacts.key_facts.map((f) => f.fact),
    ...params.mergedFacts.extracted_numbers,
    ...(params.sourceExtractedNumbers ?? []),
  ];

  const sourceQuantities: ExtractedQuantity[] = [];
  const sourceCanonicalSet = new Set<string>();
  const sourceRawNumbers = new Set<string>();

  for (const txt of sourceTexts) {
    for (const qty of extractQuantities(txt)) {
      sourceQuantities.push(qty);
      sourceCanonicalSet.add(qty.canonical);
      sourceRawNumbers.add(qty.raw);
    }
  }

  const draftFields: Array<{ field: string; text: string }> = [
    { field: "headline", text: params.draft.headline },
    { field: "highlight_token", text: params.draft.highlight_token },
    ...params.draft.executive_bullets.map((text, idx) => ({
      field: `executive_bullets[${idx}]`,
      text,
    })),
    ...(params.draft.carousel_slides?.flatMap((s, idx) => [
      { field: `carousel_slides[${idx}].title`, text: s.title },
      { field: `carousel_slides[${idx}].body`, text: s.body },
    ]) ?? []),
    { field: "caption_text", text: params.draft.caption_text },
  ];

  const draftRawNumbers = new Set<string>();
  const mismatches: NumericMismatch[] = [];
  const sourceValueList = Array.from(sourceCanonicalSet);

  for (const { field, text } of draftFields) {
    for (const qty of extractQuantities(text)) {
      draftRawNumbers.add(qty.raw);
      if (!isQuantityGrounded(qty, sourceQuantities)) {
        mismatches.push({
          field,
          draftValue: qty.raw,
          canonicalDraft: qty.canonical,
          sourceValues: sourceValueList,
        });
      }
    }
  }

  const sourceCorpus = [
    params.canonicalHeadline ?? params.mergedFacts.canonical_headline,
    ...params.mergedFacts.key_facts.map((f) => f.fact),
  ].join(" ");
  const unattributedQuotes = detectUnattributedQuotes(
    draftFields.map((f) => f.text),
    sourceCorpus,
  );

  return {
    numeric_fidelity_passed: mismatches.length === 0,
    extracted_source_numbers: Array.from(sourceRawNumbers),
    extracted_draft_numbers: Array.from(draftRawNumbers),
    mismatches,
    unattributed_quotes: unattributedQuotes,
  };
}
