import type { AdOpsSnapshot, AdvertiserRow, CreativeKitRow, FlightRow } from "@/lib/ad-ops/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

interface RawAdvertiser {
  id: string;
  org_id: string;
  client_name: string;
  industry_vertical: string;
  competitor_block_keywords: string[] | null;
  competitor_block_keywords_bn: string[] | null;
  active_status: boolean;
}

interface RawCreativeKit {
  id: string;
  advertiser_id: string;
  kit_name: string;
  version: number;
  logo_on_dark_svg_url: string;
  logo_on_light_svg_url: string;
  logo_mono_svg_url: string;
  brand_accent_hex: string;
  surface_tint_hex: string;
  lockup_label_en: string;
  lockup_label_bn: string;
  wcag_verified: boolean;
  active: boolean;
}

interface RawCampaign {
  id: string;
  advertiser_id: string;
  campaign_title: string;
}

interface RawFlight {
  id: string;
  campaign_id: string;
  creative_kit_id: string;
  inventory_format: string;
  priority_tier: 1 | 2 | 3;
  sov_weight: number;
  target_platforms: string[] | null;
  start_at_bst: string;
  end_at_bst: string;
  daily_post_cap: number | null;
  total_post_cap: number | null;
  delivered_posts: number;
  status: FlightRow["status"];
}

/**
 * Parallel RLS-scoped fetch for all PR Ad-Ops Console tabs (zero waterfalls).
 */
export async function fetchAdOpsSnapshot(orgId: string): Promise<AdOpsSnapshot> {
  const supabase = await createSupabaseServerClient();
  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [advRes, kitRes, campRes, flightRes, ledgerRes] = await Promise.all([
    supabase
      .from("pr_advertisers")
      .select(
        "id, org_id, client_name, industry_vertical, competitor_block_keywords, competitor_block_keywords_bn, active_status",
      )
      .eq("org_id", orgId)
      .order("client_name", { ascending: true }),
    supabase
      .from("ad_creative_kits")
      .select(
        "id, advertiser_id, kit_name, version, logo_on_dark_svg_url, logo_on_light_svg_url, logo_mono_svg_url, brand_accent_hex, surface_tint_hex, lockup_label_en, lockup_label_bn, wcag_verified, active",
      )
      .eq("org_id", orgId)
      .order("created_at", { ascending: false }),
    supabase.from("ad_campaigns").select("id, advertiser_id, campaign_title").eq("org_id", orgId),
    supabase
      .from("ad_flights")
      .select(
        "id, campaign_id, creative_kit_id, inventory_format, priority_tier, sov_weight, target_platforms, start_at_bst, end_at_bst, daily_post_cap, total_post_cap, delivered_posts, status",
      )
      .eq("org_id", orgId)
      .order("priority_tier", { ascending: true })
      .order("start_at_bst", { ascending: true }),
    supabase
      .from("ad_delivery_ledger")
      .select("flight_id")
      .eq("org_id", orgId)
      .gte("created_at", sevenDaysAgoIso),
  ]);

  const advertisers: AdvertiserRow[] = ((advRes.data ?? []) as RawAdvertiser[]).map((a) => ({
    id: a.id,
    orgId: a.org_id,
    clientName: a.client_name,
    industryVertical: a.industry_vertical,
    competitorBlockKeywords: a.competitor_block_keywords ?? [],
    competitorBlockKeywordsBn: a.competitor_block_keywords_bn ?? [],
    activeStatus: a.active_status,
  }));

  const advNameById = new Map(advertisers.map((a) => [a.id, a.clientName]));
  const campaignMap = new Map(((campRes.data ?? []) as RawCampaign[]).map((c) => [c.id, c]));

  const ledgerCountByFlight = new Map<string, number>();
  for (const row of (ledgerRes.data ?? []) as Array<{ flight_id: string }>) {
    ledgerCountByFlight.set(row.flight_id, (ledgerCountByFlight.get(row.flight_id) ?? 0) + 1);
  }

  const creativeKits: CreativeKitRow[] = ((kitRes.data ?? []) as RawCreativeKit[]).map((k) => ({
    id: k.id,
    advertiserId: k.advertiser_id,
    kitName: k.kit_name,
    version: k.version,
    logoOnDarkSvgUrl: k.logo_on_dark_svg_url,
    logoOnLightSvgUrl: k.logo_on_light_svg_url,
    logoMonoSvgUrl: k.logo_mono_svg_url,
    brandAccentHex: k.brand_accent_hex,
    surfaceTintHex: k.surface_tint_hex,
    lockupLabelEn: k.lockup_label_en,
    lockupLabelBn: k.lockup_label_bn,
    wcagVerified: k.wcag_verified,
    active: k.active,
  }));

  const flights: FlightRow[] = ((flightRes.data ?? []) as RawFlight[]).map((f) => {
    const campaign = campaignMap.get(f.campaign_id);
    const advertiserId = campaign?.advertiser_id ?? "";
    return {
      id: f.id,
      campaignId: f.campaign_id,
      campaignTitle: campaign?.campaign_title ?? "Campaign",
      advertiserId,
      advertiserName: advNameById.get(advertiserId) ?? "Sponsor",
      creativeKitId: f.creative_kit_id,
      inventoryFormat: f.inventory_format,
      priorityTier: f.priority_tier,
      sovWeight: f.sov_weight,
      targetPlatforms: f.target_platforms ?? [],
      startAtBst: f.start_at_bst,
      endAtBst: f.end_at_bst,
      dailyPostCap: f.daily_post_cap,
      totalPostCap: f.total_post_cap,
      deliveredPosts: f.delivered_posts,
      deliveredLast7d: ledgerCountByFlight.get(f.id) ?? 0,
      status: f.status,
    };
  });

  const total7dDeliveries = Array.from(ledgerCountByFlight.values()).reduce((s, n) => s + n, 0);

  return { advertisers, creativeKits, flights, total7dDeliveries };
}
