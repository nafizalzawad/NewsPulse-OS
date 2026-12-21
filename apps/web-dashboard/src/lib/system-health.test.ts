import { describe, expect, it } from "vitest";
import {
  DlqRetryRequestSchema,
  SpendCapUpdateSchema,
  classifyOAuthBadge,
  computeDaysUntilExpiry,
  computeSpendRatioPercent,
} from "./system-health";

describe("/app/system health math & action validation", () => {
  it("computes spend percentages, OAuth expiry countdowns, and badge tiers", () => {
    expect(computeSpendRatioPercent(8.5, 10)).toBe(85);
    expect(computeSpendRatioPercent(15, 10)).toBe(100);
    expect(computeSpendRatioPercent(3, 0)).toBe(0);

    const nowMs = Date.parse("2026-12-21T00:00:00.000Z");
    expect(computeDaysUntilExpiry("2026-12-28T00:00:00.000Z", nowMs)).toBe(7);
    expect(computeDaysUntilExpiry(null, nowMs)).toBeNull();

    expect(classifyOAuthBadge("NEEDS_REAUTH", 30)).toBe("crimson");
    expect(classifyOAuthBadge("ACTIVE", 7)).toBe("amber");
    expect(classifyOAuthBadge("ACTIVE", 40)).toBe("emerald");
  });

  it("validates DLQ retry and spend cap update payloads strictly", () => {
    expect(DlqRetryRequestSchema.parse({ queue_name: "dead-letter", job_id: "job-123" })).toEqual({
      queue_name: "dead-letter",
      job_id: "job-123",
    });
    expect(() => DlqRetryRequestSchema.parse({ queue_name: "", job_id: "job-1" })).toThrow();

    expect(
      SpendCapUpdateSchema.parse({ provider: "llm", soft_cap_usd: 8, hard_cap_usd: 10 }),
    ).toBeDefined();
    expect(() =>
      SpendCapUpdateSchema.parse({ provider: "llm", soft_cap_usd: 12, hard_cap_usd: 10 }),
    ).toThrow();
  });
});
