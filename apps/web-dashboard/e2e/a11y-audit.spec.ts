import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachConsoleAndHydrationGuard, hasOrgACredentials, loginAsOrgA } from "./helpers";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.describe("WCAG 2.1 AA Accessibility Audit (@axe-core/playwright)", () => {
  test("/login has zero critical or serious axe-core violations and zero hydration warnings", async ({
    page,
  }) => {
    const guard = attachConsoleAndHydrationGuard(page);
    await page.goto("/login");

    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    const blockers = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );

    expect(blockers, `WCAG blockers on /login:\n${JSON.stringify(blockers, null, 2)}`).toHaveLength(
      0,
    );
    guard.assertClean();
  });

  test("authenticated studio routes pass axe-core AA with zero critical/serious violations", async ({
    page,
  }) => {
    test.skip(
      !hasOrgACredentials(),
      "Requires E2E_ORG_A_EMAIL and E2E_ORG_A_PASSWORD against running local Supabase.",
    );

    const guard = attachConsoleAndHydrationGuard(page);
    await loginAsOrgA(page);

    for (const route of [
      "/app/newsroom",
      "/app/design-studio",
      "/app/ad-ops",
      "/app/pop-reports",
    ]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      const blockers = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(
        blockers,
        `WCAG blockers on ${route}:\n${JSON.stringify(blockers, null, 2)}`,
      ).toHaveLength(0);
    }

    guard.assertClean();
  });
});
