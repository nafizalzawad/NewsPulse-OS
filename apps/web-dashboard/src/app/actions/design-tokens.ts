"use server";

import { assertTokenAccessibility } from "@newspulse/design-tokens";
import { BrandDesignTokensSchema, type BrandDesignTokens } from "@newspulse/shared-contracts";
import { revalidatePath } from "next/cache";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { bumpSemver } from "@/lib/design-studio/versioning";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TOKEN_EDITOR_ROLES = new Set(["OWNER", "ADMIN"]);

function assertCanManageTokens(role: string): void {
  if (!TOKEN_EDITOR_ROLES.has(role)) {
    throw new Error("Forbidden: only OWNER or ADMIN can publish or roll back design tokens.");
  }
}

/**
 * Publish a new immutable semver row in `brand_design_tokens` after hard WCAG AA validation.
 */
export async function publishTokenVersionAction(params: {
  brandId: string;
  tokens: BrandDesignTokens;
  bumpLevel: "patch" | "minor";
}): Promise<{ ok: true; tokenVersion: string; rowId: string }> {
  const ctx = await getActiveOrgContext();
  assertCanManageTokens(ctx.role);
  if (!ctx.brands.some((b) => b.id === params.brandId)) {
    throw new Error("Forbidden: brand does not belong to active organization.");
  }

  const parsed = BrandDesignTokensSchema.parse({
    ...params.tokens,
    token_version: bumpSemver(params.tokens.token_version, params.bumpLevel),
  });

  const wcag = assertTokenAccessibility(parsed);
  if (!wcag.ok) {
    const first = wcag.violations[0];
    throw new Error(
      `WCAG AA violation blocks publish: ${first?.pair ?? "color pair"} ratio ${first?.actualRatio.toFixed(2) ?? "?"}:1 < ${first?.requiredRatio ?? 4.5}:1`,
    );
  }

  const supabase = await createSupabaseServerClient();

  // Deactivate current active version first (partial unique index allows max 1 is_active=true per brand).
  await supabase
    .from("brand_design_tokens")
    .update({ is_active: false })
    .eq("org_id", ctx.orgId)
    .eq("brand_id", params.brandId)
    .eq("is_active", true);

  const { data: inserted, error } = await supabase
    .from("brand_design_tokens")
    .insert({
      org_id: ctx.orgId,
      brand_id: params.brandId,
      token_version: parsed.token_version,
      tokens_jsonb: parsed,
      is_active: true,
      created_by: ctx.userId,
    })
    .select("id, token_version")
    .single();

  if (error || !inserted) {
    throw new Error(`Failed to publish design tokens: ${error?.message ?? "Insert failed"}`);
  }

  revalidatePath("/app/design-studio");
  return { ok: true, tokenVersion: inserted.token_version as string, rowId: inserted.id as string };
}

/**
 * 1-Click immutable rollback: activates a prior `brand_design_tokens` row without deleting history.
 */
export async function rollbackTokenVersionAction(params: {
  brandId: string;
  tokenRowId: string;
}): Promise<{ ok: true; tokenVersion: string }> {
  const ctx = await getActiveOrgContext();
  assertCanManageTokens(ctx.role);
  const supabase = await createSupabaseServerClient();

  const { data: target, error: findErr } = await supabase
    .from("brand_design_tokens")
    .select("id, token_version")
    .eq("id", params.tokenRowId)
    .eq("org_id", ctx.orgId)
    .eq("brand_id", params.brandId)
    .single();

  if (findErr || !target) {
    throw new Error("Target token version not found.");
  }

  await supabase
    .from("brand_design_tokens")
    .update({ is_active: false })
    .eq("org_id", ctx.orgId)
    .eq("brand_id", params.brandId)
    .eq("is_active", true);

  const { error: actErr } = await supabase
    .from("brand_design_tokens")
    .update({ is_active: true })
    .eq("id", target.id)
    .eq("org_id", ctx.orgId)
    .eq("brand_id", params.brandId);

  if (actErr) {
    throw new Error(`Rollback failed: ${actErr.message}`);
  }

  revalidatePath("/app/design-studio");
  return { ok: true, tokenVersion: target.token_version as string };
}
