import { SAFETY_CONFIDENCE_FLOOR, TRAGEDY_SENTIMENTS, type AdSafetyContext } from "./types.js";

/**
 * Audited Bangla crisis / tragedy keyword & root-stem denylist.
 * Covers fatalities, fires, road/ferry/plane accidents, murders, assaults,
 * floods, earthquakes, communal violence, and national mourning.
 */
export const BANGLA_CRISIS_TERMS = [
  // Fatalities & casualties
  "নিহত",
  "মৃত্যু",
  "মারা গেছে",
  "মারা যান",
  "প্রাণহানি",
  "মরদেহ",
  "লাশ",
  "দাফন",
  "জানাজা",
  "শহীদ",
  // Fires & explosions
  "আগুন",
  "অগ্নিকাণ্ড",
  "বিস্ফোরণ",
  "দগ্ধ",
  "বোমা",
  // Road / ferry / rail / plane accidents
  "দুর্ঘটনা",
  "সড়ক দুর্ঘটনা",
  "লঞ্চডুবি",
  "নৌকাডুবি",
  "বিমান বিধ্বস্ত",
  "রেল দুর্ঘটনা",
  "ধসে পড়েছে",
  // Violence, murder & assault
  "হত্যা",
  "খুন",
  "ধর্ষণ",
  "হামলা",
  "সহিংসতা",
  "সন্ত্রাসী",
  "গুলিবিদ্ধ",
  "রক্তক্ষয়ী",
  "অপহরণ",
  // Natural disasters
  "বন্যা",
  "ভূমিকম্প",
  "ঘূর্ণিঝড়",
  "জলোচ্ছ্বাস",
  "ভূমিধস",
  "দুর্যোগ",
  // Communal violence & national mourning
  "সাম্প্রদায়িক",
  "দাঙ্গা",
  "রাষ্ট্রীয় শোক",
  "শোক দিবস",
  "মর্মান্তিক",
] as const;

/**
 * Audited English crisis / tragedy keyword & root-stem denylist.
 * Evaluated with case-insensitive word-boundary checks to minimize false positives.
 */
export const ENGLISH_CRISIS_TERMS = [
  // Fatalities & casualties
  "fatal",
  "fatality",
  "fatalities",
  "killed",
  "kill",
  "death",
  "dead",
  "deceased",
  "casualty",
  "casualties",
  "corpse",
  "funeral",
  "mourning",
  // Fires & explosions
  "fire",
  "blaze",
  "inferno",
  "explosion",
  "blast",
  "bomb",
  "bombing",
  // Accidents
  "crash",
  "collision",
  "derailment",
  "capsized",
  "plane crash",
  "ferry disaster",
  "accident",
  "collapse",
  // Murder, assault & violence
  "murder",
  "murdered",
  "homicide",
  "assault",
  "stabbed",
  "shooting",
  "terrorist",
  "massacre",
  "lynched",
  "rape",
  "kidnapped",
  // Disasters
  "flood",
  "flooding",
  "earthquake",
  "cyclone",
  "landslide",
  "disaster",
  // Communal unrest
  "riot",
  "communal violence",
  "national mourning",
] as const;

const ZERO_WIDTH_AND_INVISIBLE_RE = /(?:\u200B|\u200C|\u200D|\u200E|\u200F|\u2060|\uFEFF|\u00AD)/g;
const MULTI_SPACE_RE = /\s+/g;
const BLOCKED_SENTIMENT_SET = new Set<string>(TRAGEDY_SENTIMENTS);

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const COMPILED_EN_PATTERNS: ReadonlyArray<{ term: string; pattern: RegExp }> =
  ENGLISH_CRISIS_TERMS.map((term) => ({
    term,
    pattern: new RegExp(`\\b${escapeRegex(term)}\\b`, "i"),
  }));

export type TragedyGateResult =
  | { safe: true; normalizedText: string; matchedSignals: readonly [] }
  | {
      safe: false;
      reason: "TRAGEDY_AD_BLOCKED";
      normalizedText: string;
      matchedSignals: readonly string[];
    };

/**
 * Normalize Bangla/bilingual text into Unicode NFC and strip zero-width joiners/controls
 * (`\u200C`, `\u200D`, `\uFEFF`, etc.) so obfuscated crisis terms never bypass detection.
 */
export function normalizeBanglaForSafety(text: string): string {
  return text
    .normalize("NFC")
    .replace(ZERO_WIDTH_AND_INVISIBLE_RE, "")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
}

/**
 * Step 1 — Default-Closed Tragedy & Brand-Safety Hard Gate.
 * Overrides even Priority 1 Flash Takeovers; zero sponsor flags may bypass this check.
 */
export function evaluateTragedyGate(safety: AdSafetyContext | null | undefined): TragedyGateResult {
  const matchedSignals: string[] = [];

  if (!safety || typeof safety !== "object") {
    return {
      safe: false,
      reason: "TRAGEDY_AD_BLOCKED",
      normalizedText: "",
      matchedSignals: ["SAFETY_CONTEXT_MISSING"],
    };
  }

  if (safety.sponsor_safe !== true) {
    matchedSignals.push("SPONSOR_SAFE_FALSE");
  }

  const confidence = safety.safety_confidence;
  if (
    typeof confidence !== "number" ||
    !Number.isFinite(confidence) ||
    confidence < SAFETY_CONFIDENCE_FLOOR
  ) {
    matchedSignals.push(`CONFIDENCE_BELOW_FLOOR:${String(confidence)}`);
  }

  if (BLOCKED_SENTIMENT_SET.has(safety.sentiment)) {
    matchedSignals.push(`BLOCKED_SENTIMENT:${safety.sentiment}`);
  }

  const rawText = typeof safety.story_text === "string" ? safety.story_text : "";
  const normalizedText = normalizeBanglaForSafety(rawText);

  for (const term of BANGLA_CRISIS_TERMS) {
    const normalizedTerm = normalizeBanglaForSafety(term);
    if (normalizedTerm.length > 0 && normalizedText.includes(normalizedTerm)) {
      matchedSignals.push(`BN_KEYWORD:${term}`);
    }
  }

  for (const { term, pattern } of COMPILED_EN_PATTERNS) {
    if (pattern.test(normalizedText)) {
      matchedSignals.push(`EN_KEYWORD:${term}`);
    }
  }

  if (matchedSignals.length > 0) {
    return {
      safe: false,
      reason: "TRAGEDY_AD_BLOCKED",
      normalizedText,
      matchedSignals,
    };
  }

  return {
    safe: true,
    normalizedText,
    matchedSignals: [],
  };
}
