import { describe, expect, it } from "vitest";
import {
  buildNumericComparisonRows,
  classifyPostTab,
  formatAgeMinutes,
  normalizeNumericToken,
} from "./numeric-diff";

describe("Newsroom Hub numeric diff and queue helpers", () => {
  it("normalizes Bangla and English numerals/units and marks exact equivalents matched", () => {
    expect(normalizeNumericToken("১০%")).toBe("10%");
    expect(normalizeNumericToken("৫০ বেসিস পয়েন্ট")).toBe("50 bps");
    expect(normalizeNumericToken("৳৫০০ কোটি")).toBe("bdt500 crore");

    const rows = buildNumericComparisonRows(
      ["10%", "50 bps", "৳500 কোটি"],
      ["১০%", "৫০ বেসিস পয়েন্ট", "৳৫০ কোটি"],
    );

    const matched = rows.filter((r) => r.matched);
    const mismatched = rows.filter((r) => !r.matched);

    expect(matched).toHaveLength(2);
    expect(mismatched).toHaveLength(2);
    // Mismatches sort first for instant sub-editor visibility
    expect(rows[0]?.matched).toBe(false);
  });

  it("classifies approval statuses into the 3 queue tabs and formats age in minutes", () => {
    expect(classifyPostTab("PENDING")).toBe("pending");
    expect(classifyPostTab("APPROVED")).toBe("scheduled");
    expect(classifyPostTab("AUTO_APPROVED")).toBe("scheduled");
    expect(classifyPostTab("PUBLISHED")).toBe("scheduled");
    expect(classifyPostTab("REJECTED")).toBe("rejected");
    expect(classifyPostTab("FAILED")).toBe("rejected");

    const now = Date.parse("2026-12-20T16:45:00Z");
    expect(formatAgeMinutes("2026-12-20T16:33:00Z", now)).toBe("12m");
    expect(formatAgeMinutes("2026-12-20T14:15:00Z", now)).toBe("2h 30m");
  });
});
