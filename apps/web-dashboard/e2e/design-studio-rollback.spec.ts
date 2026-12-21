import { expect, test } from "@playwright/test";
import { attachConsoleAndHydrationGuard, hasOrgACredentials, loginAsOrgA } from "./helpers";

test.describe("Design DNA Studio WCAG Gate & 1-Click Rollback", () => {
  test("blocks low-contrast #333333 ink, publishes valid patch, and rolls back cleanly", async ({
    page,
  }) => {
    test.skip(
      !hasOrgACredentials(),
      "Requires E2E_ORG_A_EMAIL and E2E_ORG_A_PASSWORD against running local Supabase.",
    );

    const guard = attachConsoleAndHydrationGuard(page);
    await loginAsOrgA(page);
    await page.goto("/app/design-studio");

    const primaryInkInput = page.getByLabel("Primary Ink color value");
    await expect(primaryInkInput).toBeVisible();

    // Enter intentionally low-contrast color (#333333 on obsidian dark surface).
    await primaryInkInput.fill("#333333");
    await expect(page.getByRole("status")).toContainText(/Publish Locked/i);
    await expect(page.getByRole("button", { name: /Publish Patch/i })).toBeDisabled();

    // Restore compliant high-contrast ink.
    await primaryInkInput.fill("#F4F4F5");
    await expect(page.getByRole("status")).toContainText(/WCAG AA\/AAA Passed/i);
    await expect(page.getByRole("button", { name: /Publish Patch/i })).toBeEnabled();

    // Confirm all 6 platform preview cards are mounted.
    for (const label of [
      "Instagram 4:5",
      "IG Carousel 1+5",
      "Facebook 4:5",
      "LinkedIn Paper 4:5",
      "X Split-Pane 16:9",
      "Story Vertical 9:16",
    ]) {
      await expect(page.getByText(label)).toBeVisible();
    }

    // Publish patch -> new semver version -> 1-Click Rollback.
    await page.getByRole("button", { name: /Publish Patch/i }).click();
    await expect(page.getByRole("status")).toContainText(/Published immutable token version/i);

    await page.getByRole("button", { name: /History/i }).click();
    const rollbackBtn = page.getByRole("button", { name: /Rollback/i }).first();
    await expect(rollbackBtn).toBeVisible();
    await rollbackBtn.click();
    await expect(page.getByRole("status")).toContainText(/Rolled back active design DNA/i);

    guard.assertClean();
  });
});
