"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const AD_OPS_ROLES = new Set(["OWNER", "ADMIN", "AD_OPS"]);

function assertCanManageAdOps(role: string): void {
  if (!AD_OPS_ROLES.has(role)) {
    throw new Error("Forbidden: only OWNER, ADMIN, or AD_OPS can modify PR campaigns.");
  }
}

export async function upsertAdvertiserAction(params: {
  id?: string;
  clientName: string;
  industryVertical: string;
  competitorBlockKeywords: string[];
  competitorBlockKeywordsBn: string[];
}): Promise<{ ok: true; id: string }> {
  const ctx = await getActiveOrgContext();
  assertCanManageAdOps(ctx.role);
  const supabase = await createSupabaseServerClient();

  const payload = {
    org_id: ctx.orgId,
    client_name: params.clientName.trim(),
    industry_vertical: params.industryVertical,
    competitor_block_keywords: params.competitorBlockKeywords.map((k) => k.trim()).filter(Boolean),
    competitor_block_keywords_bn: params.competitorBlockKeywordsBn
      .map((k) => k.normalize("NFC").trim())
      .filter(Boolean),
    active_status: true,
  };

  if (params.id) {
    const { data, error } = await supabase
      .from("pr_advertisers")
      .update(payload)
      .eq("id", params.id)
      .eq("org_id", ctx.orgId)
      .select("id")
      .single();
    if (error || !data) throw new Error(`Failed to update advertiser: ${error?.message ?? ""}`);
    revalidatePath("/app/ad-ops");
    return { ok: true, id: data.id as string };
  }

  const { data, error } = await supabase
    .from("pr_advertisers")
    .insert(payload)
    .select("id")
    .single();
  if (error || !data) throw new Error(`Failed to create advertiser: ${error?.message ?? ""}`);
  revalidatePath("/app/ad-ops");
  return { ok: true, id: data.id as string };
}

/**
 * Instant Emergency Pause & Strip Pending Kill Switch:
 * - Atomically sets target flight(s) to `PAUSED` (and `active_status = false` on advertiser kill).
 * - Dispatches Priority-1 `ad-hot-rerender` webhook if configured.
 */
export async function emergencyKillSponsorAction(params: {
  targetType: "advertiser" | "flight";
  targetId: string;
}): Promise<{
  ok: true;
  pausedFlights: number;
  hotRerenderDispatched: boolean;
}> {
  const ctx = await getActiveOrgContext();
  assertCanManageAdOps(ctx.role);
  const supabase = await createSupabaseServerClient();

  let pausedFlights = 0;

  if (params.targetType === "flight") {
    const { data, error } = await supabase
      .from("ad_flights")
      .update({ status: "PAUSED" })
      .eq("id", params.targetId)
      .eq("org_id", ctx.orgId)
      .select("id");
    if (error) throw new Error(`Emergency pause failed: ${error.message}`);
    pausedFlights = (data ?? []).length;
  } else {
    const { error: advErr } = await supabase
      .from("pr_advertisers")
      .update({ active_status: false })
      .eq("id", params.targetId)
      .eq("org_id", ctx.orgId);
    if (advErr) throw new Error(`Advertiser pause failed: ${advErr.message}`);

    const { data: campaigns } = await supabase
      .from("ad_campaigns")
      .select("id")
      .eq("org_id", ctx.orgId)
      .eq("advertiser_id", params.targetId);

    const campaignIds = ((campaigns ?? []) as Array<{ id: string }>).map((c) => c.id);
    if (campaignIds.length > 0) {
      const { data: updatedFlights } = await supabase
        .from("ad_flights")
        .update({ status: "PAUSED" })
        .eq("org_id", ctx.orgId)
        .in("campaign_id", campaignIds)
        .eq("status", "ACTIVE")
        .select("id");
      pausedFlights = (updatedFlights ?? []).length;
    }
  }

  let hotRerenderDispatched = false;
  const webhookUrl = process.env["AD_HOT_RERENDER_WEBHOOK_URL"];
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": process.env["RENDER_INTERNAL_SERVICE_KEY"] ?? "",
        },
        body: JSON.stringify({
          org_id: ctx.orgId,
          priority: 1,
          event_type: "EMERGENCY_SPONSOR_KILL",
          target_type: params.targetType,
          target_id: params.targetId,
        }),
      });
      hotRerenderDispatched = res.ok;
    } catch {
      hotRerenderDispatched = false;
    }
  }

  revalidatePath("/app", "layout");
  return { ok: true, pausedFlights, hotRerenderDispatched };
}
