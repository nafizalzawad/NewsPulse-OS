"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import {
  ACTIVE_BRAND_COOKIE,
  ACTIVE_ORG_COOKIE,
  getActiveOrgContext,
} from "@/lib/auth/org-context";

/**
 * Switch active tenant organization strictly after verifying membership under RLS.
 */
export async function switchActiveOrgAction(nextOrgId: string): Promise<void> {
  const ctx = await getActiveOrgContext();
  const isMember = ctx.memberships.some((m) => m.orgId === nextOrgId);
  if (!isMember) {
    throw new Error("Forbidden: user is not a member of the requested organization.");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_ORG_COOKIE, nextOrgId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  // Reset brand filter when switching tenants so cross-tenant brand IDs never stick.
  cookieStore.delete(ACTIVE_BRAND_COOKIE);
  revalidatePath("/app", "layout");
}

/**
 * Filter active workspace views to a specific brand (`"ALL"` clears filter).
 */
export async function switchActiveBrandAction(nextBrandId: string): Promise<void> {
  const ctx = await getActiveOrgContext();
  const cookieStore = await cookies();

  if (nextBrandId === "ALL" || nextBrandId.trim() === "") {
    cookieStore.delete(ACTIVE_BRAND_COOKIE);
  } else {
    const belongsToOrg = ctx.brands.some((b) => b.id === nextBrandId);
    if (!belongsToOrg) {
      throw new Error("Forbidden: brand does not belong to active organization.");
    }
    cookieStore.set(ACTIVE_BRAND_COOKIE, nextBrandId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
    });
  }

  revalidatePath("/app", "layout");
}
