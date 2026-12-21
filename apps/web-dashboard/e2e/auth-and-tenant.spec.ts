import { expect, test } from "@playwright/test";
import {
  E2E_ENV,
  attachConsoleAndHydrationGuard,
  hasOrgACredentials,
  loginAsOrgA,
} from "./helpers";

test.describe("Auth & Multi-Tenant RLS Isolation", () => {
  test("redirects unauthenticated visitors from all /app/* routes to /login", async ({ page }) => {
    const guard = attachConsoleAndHydrationGuard(page);

    for (const protectedPath of [
      "/app/newsroom",
      "/app/design-studio",
      "/app/ad-ops",
      "/app/pop-reports",
      "/app/system",
    ]) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login/);
      await expect(
        page.getByRole("heading", { name: /NewsPulse OS Control Plane/i }),
      ).toBeVisible();
    }

    guard.assertClean();
  });

  test("logs in as Org A and blocks direct navigation to Org B post UUID under RLS", async ({
    page,
  }) => {
    test.skip(
      !hasOrgACredentials(),
      "Requires E2E_ORG_A_EMAIL and E2E_ORG_A_PASSWORD against running local Supabase.",
    );

    const guard = attachConsoleAndHydrationGuard(page);
    await loginAsOrgA(page);

    await expect(page.getByText(/Live Approval Queue/i)).toBeVisible();

    if (E2E_ENV.orgBPostId) {
      await page.goto(`/app/newsroom?post=${encodeURIComponent(E2E_ENV.orgBPostId)}`);
      await expect(page.locator("body")).not.toContainText(E2E_ENV.orgBHeadlineNeedle);
    }

    guard.assertClean();
  });
});
