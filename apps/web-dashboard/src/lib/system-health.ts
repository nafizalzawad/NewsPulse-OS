import { z } from "zod";

export const DlqRetryRequestSchema = z
  .object({
    queue_name: z.string().trim().min(2).max(80),
    job_id: z.string().trim().min(1).max(160),
  })
  .strict();

export type DlqRetryRequest = z.infer<typeof DlqRetryRequestSchema>;

export const SpendCapUpdateSchema = z
  .object({
    provider: z.enum(["llm", "firecrawl"]),
    soft_cap_usd: z.number().min(0.5).max(500),
    hard_cap_usd: z.number().min(1).max(1000),
  })
  .strict()
  .refine((v) => v.soft_cap_usd <= v.hard_cap_usd, {
    message: "Soft cap must be <= hard cap",
    path: ["soft_cap_usd"],
  });

export interface SystemQueueMetric {
  queue: string;
  waiting: number;
  active: number;
  failed: number;
  latestFailedJobId?: string | null;
}

export interface SystemSpendMeter {
  provider: "llm" | "firecrawl";
  label: string;
  spentUsd: number;
  softCapUsd: number;
  hardCapUsd: number;
}

export interface SystemSourceRow {
  id: string;
  name: string;
  domain: string;
  language: string;
  consecutiveFailures: number;
  lastFetchedAt: string | null;
  isActive: boolean;
}

export interface SystemOAuthRow {
  id: string;
  platform: string;
  accountName: string;
  status: string;
  tokenExpiresAt: string | null;
  lastRotatedAt: string | null;
  daysUntilExpiry: number | null;
}

export function computeSpendRatioPercent(spentUsd: number, hardCapUsd: number): number {
  if (hardCapUsd <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, spentUsd) / hardCapUsd) * 100));
}

export function computeDaysUntilExpiry(
  tokenExpiresAt: string | null,
  nowMs = Date.now(),
): number | null {
  if (!tokenExpiresAt) return null;
  const targetMs = Date.parse(tokenExpiresAt);
  if (!Number.isFinite(targetMs)) return null;
  return Math.ceil((targetMs - nowMs) / (24 * 60 * 60 * 1000));
}

export function classifyOAuthBadge(
  status: string,
  daysUntilExpiry: number | null,
): "crimson" | "amber" | "emerald" {
  if (status === "NEEDS_REAUTH" || status === "EXPIRED" || status === "REVOKED") return "crimson";
  if (daysUntilExpiry !== null && daysUntilExpiry < 10) return "amber";
  return "emerald";
}
