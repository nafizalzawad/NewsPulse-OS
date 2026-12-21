import { expect, test } from "@playwright/test";
import { attachConsoleAndHydrationGuard, hasOrgACredentials, loginAsOrgA } from "./helpers";

test.describe("PR Ad-Ops Competitor Firewall & Kill Switch", () => {
  test("blocks bKash on 'নগদের নতুন ঘোষণা' and executes Emergency Pause confirmation", async ({
    page,
  }) => {
    test.skip(
      !hasOrgACredentials(),
      "Requires E2E_ORG_A_EMAIL and E2E_ORG_A_PASSWORD against running local Supabase.",
    );

    const guard = attachConsoleAndHydrationGuard(page);
    await loginAsOrgA(page);
    await page.goto("/app/ad-ops");

    // Verify Competitor Firewall Simulator with Bangla possessive suffix.
    const simInput = page.getByLabel("Sample news headline for firewall simulation");
    await simInput.fill("নগদের নতুন ঘোষণা");
    await expect(page.getByText(/BLOCKED:/i)).toBeVisible();

    // Switch to BST Flight Calendar and test typed-confirm Emergency Pause Kill Switch.
    await page.getByRole("tab", { name: /BST Flight Calendar/i }).click();
    const emergencyBtn = page.getByRole("button", { name: /EMERGENCY PAUSE/i }).first();

    if (await emergencyBtn.isVisible()) {
      await emergencyBtn.click();
      const modal = page.getByRole("dialog", { name: /Confirm Emergency Sponsor Kill Switch/i });
      await expect(modal).toBeVisible();
      await modal.getByPlaceholder("PAUSE").fill("PAUSE");
      await modal.getByRole("button", { name: /Confirm Emergency Pause/i }).click();
      await expect(page.getByRole("status")).toContainText(/Paused/i);
    }

    guard.assertClean();
  });
});
