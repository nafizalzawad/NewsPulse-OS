import { computePopKpis } from "@/lib/pop-reports/metrics-and-export";
import type { PopFilters, PopLedgerRow, PopReportData } from "@/lib/pop-reports/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

interface RawLedger {
  id: string;
  flight_id: string;
  brand_id: string;
  generated_post_id: string;
  platform: string;
  rendered_asset_r2_url: string;
  live_post_url: string | null;
  published_at: string | null;
  created_at: string;
  reach_24h: number | null;
  impressions_48h: number | null;
  engagement_48h: number | null;
  verified_hash: string;
}

function formatBst(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)} BST`;
}

export async function fetchPopReportData(
  orgId: string,
  filters: PopFilters = {},
): Promise<PopReportData> {
  const supabase = await createSupabaseServerClient();

  const [ledgerRes, flightsRes, campRes, advRes, brandsRes, postsRes] = await Promise.all([
    supabase
      .from("ad_delivery_ledger")
      .select(
        "id, flight_id, brand_id, generated_post_id, platform, rendered_asset_r2_url, live_post_url, published_at, created_at, reach_24h, impressions_48h, engagement_48h, verified_hash",
      )
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("ad_flights").select("id, campaign_id, total_post_cap").eq("org_id", orgId),
    supabase
      .from("ad_campaigns")
      .select("id, advertiser_id, campaign_title, contracted_value_bdt")
      .eq("org_id", orgId),
    supabase.from("pr_advertisers").select("id, client_name").eq("org_id", orgId),
    supabase.from("brands").select("id, name").eq("org_id", orgId),
    supabase
      .from("generated_posts")
      .select("id, editorial_payload_jsonb")
      .eq("org_id", orgId)
      .limit(500),
  ]);

  const flightMap = new Map(
    (
      (flightsRes.data ?? []) as Array<{
        id: string;
        campaign_id: string;
        total_post_cap: number | null;
      }>
    ).map((f) => [f.id, f]),
  );
  const campMap = new Map(
    (
      (campRes.data ?? []) as Array<{
        id: string;
        advertiser_id: string;
        campaign_title: string;
        contracted_value_bdt: number | string;
      }>
    ).map((c) => [c.id, c]),
  );
  const advMap = new Map(
    ((advRes.data ?? []) as Array<{ id: string; client_name: string }>).map((a) => [
      a.id,
      a.client_name,
    ]),
  );
  const brandMap = new Map(
    ((brandsRes.data ?? []) as Array<{ id: string; name: string }>).map((b) => [b.id, b.name]),
  );
  const postHeadlineMap = new Map(
    (
      (postsRes.data ?? []) as Array<{
        id: string;
        editorial_payload_jsonb: { headline?: string } | null;
      }>
    ).map((p) => [p.id, p.editorial_payload_jsonb?.headline ?? "Sponsored Post"]),
  );

  const allRows: PopLedgerRow[] = ((ledgerRes.data ?? []) as RawLedger[]).map((row) => {
    const flight = flightMap.get(row.flight_id);
    const camp = flight ? campMap.get(flight.campaign_id) : undefined;
    const advId = camp?.advertiser_id ?? "";
    const ts = row.published_at ?? row.created_at;
    return {
      id: row.id,
      flightId: row.flight_id,
      campaignId: camp?.id ?? "",
      campaignTitle: camp?.campaign_title ?? "Campaign",
      contractedValueBdt: Number(camp?.contracted_value_bdt ?? 0),
      advertiserId: advId,
      advertiserName: advMap.get(advId) ?? "Advertiser",
      brandId: row.brand_id,
      brandName: brandMap.get(row.brand_id) ?? "Brand",
      platform: row.platform,
      headline: postHeadlineMap.get(row.generated_post_id) ?? "Sponsored Post",
      renderedAssetR2Url: row.rendered_asset_r2_url,
      livePostUrl: row.live_post_url,
      publishedAtBst: formatBst(ts),
      reach24h: row.reach_24h ?? 0,
      impressions48h: row.impressions_48h ?? 0,
      engagement48h: row.engagement_48h ?? 0,
      verifiedHash: row.verified_hash,
    };
  });

  const filtered = allRows.filter((r) => {
    if (filters.advertiserId && r.advertiserId !== filters.advertiserId) return false;
    if (filters.campaignId && r.campaignId !== filters.campaignId) return false;
    if (filters.brandId && r.brandId !== filters.brandId) return false;
    if (filters.platform && r.platform !== filters.platform) return false;
    return true;
  });

  const uniqueFlightIds = new Set(filtered.map((r) => r.flightId));
  let contractedPosts = 0;
  for (const fId of uniqueFlightIds) {
    contractedPosts += flightMap.get(fId)?.total_post_cap ?? 0;
  }
  const uniqueCampaignIds = new Set(filtered.map((r) => r.campaignId));
  let contractedValueBdt = 0;
  for (const cId of uniqueCampaignIds) {
    contractedValueBdt += Number(campMap.get(cId)?.contracted_value_bdt ?? 0);
  }

  return {
    rows: filtered,
    kpis: computePopKpis({
      rows: filtered,
      contractedPosts,
      contractedValueBdt,
      totalOrgDeliveries: allRows.length,
    }),
    options: {
      advertisers: Array.from(advMap.entries()).map(([id, name]) => ({ id, name })),
      campaigns: Array.from(campMap.values()).map((c) => ({
        id: c.id,
        title: c.campaign_title,
        advertiserId: c.advertiser_id,
      })),
      brands: Array.from(brandMap.entries()).map(([id, name]) => ({ id, name })),
      platforms: Array.from(new Set(allRows.map((r) => r.platform))).sort(),
    },
    totalOrgDeliveries: allRows.length,
  };
}
