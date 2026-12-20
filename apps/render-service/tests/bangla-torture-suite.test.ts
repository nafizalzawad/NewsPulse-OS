import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { runBanglaTortureSuite } from "./torture-runner.mjs";

describe("25-Case Bangla Typography & Visual Regression Harness", () => {
  it("passes 25/25 geometric, font, overlap, safe-zone, and tragedy-mode assertions and writes HTML report", async () => {
    const summary = await runBanglaTortureSuite();
    expect(summary.total).toBe(25);
    expect(summary.failed).toEqual([]);
    expect(summary.passed).toBe(25);
    expect(fs.existsSync(summary.reportPath)).toBe(true);
    const reportHtml = fs.readFileSync(summary.reportPath, "utf8");
    expect(reportHtml).toContain("25/25 PASSED");
    expect(reportHtml).toContain("CASE-25");
  }, 120_000);
});
