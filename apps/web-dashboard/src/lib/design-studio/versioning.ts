import type { BrandDesignTokens } from "@newspulse/shared-contracts";

export interface TokenDiffEntry {
  path: string;
  before: string;
  after: string;
}

export interface TokenVersionRow {
  id: string;
  brandId: string;
  tokenVersion: string;
  tokens: BrandDesignTokens;
  isActive: boolean;
  createdAt: string;
}

/**
 * Increment a semantic version string (`X.Y.Z`) cleanly for immutable token publishing.
 */
export function bumpSemver(current: string, level: "patch" | "minor" = "patch"): string {
  const parts = current.split(".").map((n) => Number.parseInt(n, 10));
  const major = Number.isFinite(parts[0]) ? (parts[0] ?? 2) : 2;
  const minor = Number.isFinite(parts[1]) ? (parts[1] ?? 0) : 0;
  const patch = Number.isFinite(parts[2]) ? (parts[2] ?? 0) : 0;

  if (level === "minor") {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

function flattenObject(
  obj: unknown,
  prefix = "",
  out: Map<string, string> = new Map(),
): Map<string, string> {
  if (obj === null || typeof obj !== "object") {
    out.set(prefix || "root", JSON.stringify(obj));
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      flattenObject(item, `${prefix}[${idx}]`, out);
    });
    return out;
  }
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    flattenObject(val, nextPath, out);
  }
  return out;
}

/**
 * Compute deterministic flat JSON diff between two BrandDesignTokens versions.
 */
export function computeTokenJsonDiff(
  before: BrandDesignTokens,
  after: BrandDesignTokens,
): TokenDiffEntry[] {
  const left = flattenObject(before);
  const right = flattenObject(after);
  const keys = Array.from(new Set([...left.keys(), ...right.keys()])).sort();
  const diffs: TokenDiffEntry[] = [];

  for (const key of keys) {
    const bVal = left.get(key) ?? "—";
    const aVal = right.get(key) ?? "—";
    if (bVal !== aVal) {
      diffs.push({ path: key, before: bVal, after: aVal });
    }
  }
  return diffs;
}
