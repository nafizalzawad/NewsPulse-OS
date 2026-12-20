import type { NewsroomTab, NumericComparisonRow } from "@/lib/newsroom/types";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";
const ASCII_DIGITS = "0123456789";

export function normalizeNumericToken(raw: string): string {
  let converted = "";
  for (const ch of raw.normalize("NFC").trim()) {
    const idx = BANGLA_DIGITS.indexOf(ch);
    converted += idx >= 0 ? (ASCII_DIGITS[idx] ?? ch) : ch;
  }
  return converted
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/\bশতাংশ\b|শতাংশ|percent/gi, "%")
    .replace(/বেসিস\s*পয়েন্ট|বেসিস\s*পয়েন্ট|বিপিএস|basis\s*points?/gi, "bps")
    .replace(/কোটি/gi, "crore")
    .replace(/লাখ|লক্ষ/gi, "lakh")
    .replace(/৳|টাকা/gi, "bdt")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Build deterministic side-by-side numeric comparison rows matching Bangla/English equivalents.
 */
export function buildNumericComparisonRows(
  sourceNumbers: readonly string[],
  draftNumbers: readonly string[],
): NumericComparisonRow[] {
  const sourceByNorm = new Map<string, string>();
  const draftByNorm = new Map<string, string>();

  for (const s of sourceNumbers) {
    const norm = normalizeNumericToken(s);
    if (norm && !sourceByNorm.has(norm)) sourceByNorm.set(norm, s);
  }
  for (const d of draftNumbers) {
    const norm = normalizeNumericToken(d);
    if (norm && !draftByNorm.has(norm)) draftByNorm.set(norm, d);
  }

  const allKeys = Array.from(new Set([...sourceByNorm.keys(), ...draftByNorm.keys()]));
  const rows: NumericComparisonRow[] = allKeys.map((norm) => {
    const sourceValue = sourceByNorm.get(norm) ?? null;
    const draftValue = draftByNorm.get(norm) ?? null;
    return {
      sourceValue,
      draftValue,
      normalized: norm,
      matched: sourceValue !== null && draftValue !== null,
    };
  });

  // Surface mismatches first so the sub-editor spots risks in < 1 second.
  rows.sort((a, b) => Number(a.matched) - Number(b.matched));
  return rows;
}

export function classifyPostTab(approvalStatus: string): NewsroomTab {
  if (approvalStatus === "PENDING") return "pending";
  if (
    approvalStatus === "APPROVED" ||
    approvalStatus === "AUTO_APPROVED" ||
    approvalStatus === "PUBLISHED"
  ) {
    return "scheduled";
  }
  return "rejected";
}

export function formatAgeMinutes(isoDate: string, nowMs: number = Date.now()): string {
  const createdMs = Date.parse(isoDate);
  if (!Number.isFinite(createdMs)) return "—";
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60_000));
  if (diffMin < 60) return `${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours}h ${diffMin % 60}m`;
  return `${Math.floor(hours / 24)}d`;
}
