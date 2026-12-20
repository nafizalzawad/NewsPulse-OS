import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const ACTIVE_ORG_COOKIE = "np_org_id";
export const ACTIVE_BRAND_COOKIE = "np_brand_id";

export type OrgRole = "OWNER" | "ADMIN" | "EDITOR" | "AD_OPS" | "VIEWER";

export interface OrgMembershipSummary {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: OrgRole;
}

export interface BrandSummary {
  id: string;
  name: string;
  slug: string;
  languageMode: "BN" | "EN" | "BILINGUAL";
  status: string;
}

export interface ActiveOrgContext {
  userId: string;
  userEmail: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: OrgRole;
  memberships: OrgMembershipSummary[];
  brands: BrandSummary[];
  activeBrandId: string | null;
}

export interface SidebarBadgeCounts {
  pendingApprovals: number;
  activeAdFlights: number;
  degradedSources: number;
}

interface RawMembershipRow {
  org_id: string;
  role: OrgRole;
  organizations: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

interface RawBrandRow {
  id: string;
  name: string;
  slug: string;
  language_mode: "BN" | "EN" | "BILINGUAL";
  status: string;
}

/**
 * Resolve requested org from cookie only if the user is an authenticated member of it.
 */
export function selectActiveMembership(
  memberships: readonly OrgMembershipSummary[],
  requestedOrgId: string | undefined,
): OrgMembershipSummary | null {
  if (memberships.length === 0) return null;
  if (requestedOrgId) {
    const match = memberships.find((m) => m.orgId === requestedOrgId);
    if (match) return match;
  }
  return memberships[0] ?? null;
}

function extractOrgMeta(rel: RawMembershipRow["organizations"]): { name: string; slug: string } {
  if (!rel) return { name: "Organization", slug: "org" };
  if (Array.isArray(rel)) {
    return rel[0] ?? { name: "Organization", slug: "org" };
  }
  return rel;
}

/**
 * Request-memoized (`React.cache`) server-side tenant context resolver.
 * Never touches `SUPABASE_SERVICE_ROLE_KEY`; executes strictly under user session + RLS.
 */
export const getActiveOrgContext = cache(async (): Promise<ActiveOrgContext> => {
  const [supabase, cookieStore] = await Promise.all([createSupabaseServerClient(), cookies()]);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: membershipRows, error: membershipError } = await supabase
    .from("org_members")
    .select("org_id, role, organizations(name, slug)")
    .eq("user_id", user.id);

  if (membershipError) {
    throw new Error(`Failed to resolve org memberships: ${membershipError.message}`);
  }

  const memberships: OrgMembershipSummary[] = ((membershipRows ?? []) as RawMembershipRow[]).map(
    (row) => {
      const meta = extractOrgMeta(row.organizations);
      return {
        orgId: row.org_id,
        orgName: meta.name,
        orgSlug: meta.slug,
        role: row.role,
      };
    },
  );

  const requestedOrgId = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  const active = selectActiveMembership(memberships, requestedOrgId);

  if (!active) {
    throw new Error("Authenticated user is not a member of any organization.");
  }

  const { data: brandRows } = await supabase
    .from("brands")
    .select("id, name, slug, language_mode, status")
    .eq("org_id", active.orgId)
    .order("name", { ascending: true });

  const brands: BrandSummary[] = ((brandRows ?? []) as RawBrandRow[]).map((b) => ({
    id: b.id,
    name: b.name,
    slug: b.slug,
    languageMode: b.language_mode,
    status: b.status,
  }));

  const requestedBrandId = cookieStore.get(ACTIVE_BRAND_COOKIE)?.value;
  const activeBrandId =
    requestedBrandId && brands.some((b) => b.id === requestedBrandId) ? requestedBrandId : null;

  return {
    userId: user.id,
    userEmail: user.email ?? "operator@newspulse.local",
    orgId: active.orgId,
    orgName: active.orgName,
    orgSlug: active.orgSlug,
    role: active.role,
    memberships,
    brands,
    activeBrandId,
  };
});

/**
 * Parallel RLS-scoped badge counts for the Studio Sidebar (zero waterfall).
 */
export const getSidebarBadgeCounts = cache(async (orgId: string): Promise<SidebarBadgeCounts> => {
  const supabase = await createSupabaseServerClient();

  const [pendingRes, flightsRes, sourcesRes] = await Promise.all([
    supabase
      .from("generated_posts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("approval_status", "PENDING"),
    supabase
      .from("ad_flights")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "ACTIVE"),
    supabase
      .from("news_sources")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .gte("consecutive_failures", 3),
  ]);

  return {
    pendingApprovals: pendingRes.count ?? 0,
    activeAdFlights: flightsRes.count ?? 0,
    degradedSources: sourcesRes.count ?? 0,
  };
});
