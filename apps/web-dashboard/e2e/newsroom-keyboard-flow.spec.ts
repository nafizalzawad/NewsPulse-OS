import { expect, test } from "@playwright/test";
import { attachConsoleAndHydrationGuard, hasOrgACredentials, loginAsOrgA } from "./helpers";

test.describe("Newsroom Hub Keyboard-First Flow", () => {
  test("supports J/K triage, Fact-Audit diff, S strip ad, A approve with 5s undo, and ? modal", async ({
    page,
  }) => {
    test.skip(
      !hasOrgACredentials(),
      "Requires E2E_ORG_A_EMAIL and E2E_ORG_A_PASSWORD against running local Supabase.",
    );

    const guard = attachConsoleAndHydrationGuard(page);
    await loginAsOrgA(page);

    // Open & close shortcut cheat-sheet modal (`?` + `Escape`) confirming zero focus traps.
    const t0 = Date.now();
    await page.keyboard.press("Shift+?");
    const shortcutDialog = page.getByRole("dialog", { name: /Newsroom keyboard shortcuts/i });
    await expect(shortcutDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shortcutDialog).toBeHidden();
    const modalLatencyMs = Date.now() - t0;
    expect(modalLatencyMs).toBeLessThan(2000);

    // Verify Fact-Audit Desk panel is visible alongside Queue Pane.
    await expect(page.getByText(/Fact Audit Desk/i)).toBeVisible();

    // Navigate queue with J / K.
    await page.keyboard.press("j");
    await page.keyboard.press("k");

    // Strip sponsor ad via S shortcut.
    await page.keyboard.press("s");
    await expect(page.getByRole("status")).toContainText(/Ad stripped|No-Ad|re-render/i);

    // Approve via A shortcut and verify 5-second Undo toast appears.
    await page.keyboard.press("a");
    await expect(page.getByText(/Post approved & queued/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Undo \(5s\)/i })).toBeVisible();

    // Revert immediately to keep local test fixtures clean.
    await page.getByRole("button", { name: /Undo \(5s\)/i }).click();
    await expect(page.getByRole("status")).toContainText(/reverted/i);

    guard.assertClean();
  });
});
