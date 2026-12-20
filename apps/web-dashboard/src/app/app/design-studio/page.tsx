import { businessPulseBdTokens } from "@newspulse/design-tokens";
import type { BrandDesignTokens } from "@newspulse/shared-contracts";
import { DesignStudioWorkspace } from "@/components/design-studio/design-studio-workspace";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import type { TokenVersionRow } from "@/lib/design-studio/versioning";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface RawTokenRow {
  id: string;
  brand_id: string;
  token_version: string;
  tokens_jsonb: BrandDesignTokens;
  is_active: boolean;
  created_at: string;
}

export default async function DesignStudioPage() {
  const ctx = await getActiveOrgContext();
  const brandId = ctx.activeBrandId ?? ctx.brands[0]?.id ?? "";

  if (!brandId) {
    return (
      <div className="mx-auto max-w-4xl rounded-md border border-white/8 bg-[#0F1115] p-6 text-sm text-zinc-400">
        No brands found for {ctx.orgName}. Create a brand first to open the Design DNA Studio.
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("brand_design_tokens")
    .select("id, brand_id, token_version, tokens_jsonb, is_active, created_at")
    .eq("org_id", ctx.orgId)
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(20);

  const versions: TokenVersionRow[] = ((data ?? []) as RawTokenRow[]).map((r) => ({
    id: r.id,
    brandId: r.brand_id,
    tokenVersion: r.token_version,
    tokens: r.tokens_jsonb,
    isActive: r.is_active,
    createdAt: r.created_at,
  }));

  const activeTokens =
    versions.find((v) => v.isActive)?.tokens ?? versions[0]?.tokens ?? businessPulseBdTokens;

  return (
    <DesignStudioWorkspace
      brandId={brandId}
      initialTokens={activeTokens}
      initialVersions={
        versions.length > 0
          ? versions
          : [
              {
                id: "preset-default",
                brandId,
                tokenVersion: businessPulseBdTokens.token_version,
                tokens: businessPulseBdTokens,
                isActive: true,
                createdAt: "Preset default",
              },
            ]
      }
    />
  );
}
