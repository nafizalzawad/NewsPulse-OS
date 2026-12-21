import { expect, type Page } from "@playwright/test";

export const E2E_ENV = {
  baseUrl: process.env["E2E_BASE_URL"] ?? "http://127.0.0.1:3000",
  orgAEmail: process.env["E2E_ORG_A_EMAIL"] ?? "",
  orgAPassword: process.env["E2E_ORG_A_PASSWORD"] ?? "",
  orgBPostId: process.env["E2E_ORG_B_POST_ID"] ?? "",
  orgBHeadlineNeedle: process.env["E2E_ORG_B_HEADLINE_NEEDLE"] ?? "Rival Test Media",
};

export function hasOrgACredentials(): boolean {
  return E2E_ENV.orgAEmail.length > 0 && E2E_ENV.orgAPassword.length > 0;
}

export interface ConsoleGuard {
  errors: string[];
  hydrationWarnings: string[];
  assertClean: () => void;
}

const HYDRATION_RE =
  /(?:hydration|did not match|server rendered html|text content does not match)/i;

/**
 * Attach listener capturing console errors, uncaught pageerrors, and React hydration warnings.
 */
export function attachConsoleAndHydrationGuard(page: Page): ConsoleGuard {
  const errors: string[] = [];
  const hydrationWarnings: string[] = [];

  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  page.on("console", (msg) => {
    const text = msg.text();
    if (HYDRATION_RE.test(text)) {
      hydrationWarnings.push(text);
    }
    if (msg.type() === "error") {
      errors.push(`console.error: ${text}`);
    }
  });

  return {
    errors,
    hydrationWarnings,
    assertClean() {
      expect(
        hydrationWarnings,
        `Hydration warnings detected:\n${hydrationWarnings.join("\n")}`,
      ).toHaveLength(0);
      expect(errors, `Console/page errors detected:\n${errors.join("\n")}`).toHaveLength(0);
    },
  };
}

/**
 * Authenticate via the real `/login` UI using Org A credentials.
 */
export async function loginAsOrgA(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Operator Email").fill(E2E_ENV.orgAEmail);
  await page.getByLabel("Password").fill(E2E_ENV.orgAPassword);
  await page.getByRole("button", { name: /Sign in to Control Plane/i }).click();
  await expect(page).toHaveURL(/\/app\/newsroom/);
}
