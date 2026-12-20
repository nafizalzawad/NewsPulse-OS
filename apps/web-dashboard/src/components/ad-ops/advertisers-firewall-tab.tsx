"use client";

import { applyCompetitorFirewall, type AdFlightCandidate } from "@newspulse/ad-decision-engine";
import { Plus, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { upsertAdvertiserAction } from "@/app/actions/ad-ops";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdvertiserRow } from "@/lib/ad-ops/types";

const VERTICALS = [
  "FINTECH",
  "TELCO",
  "FMCG",
  "BANKING",
  "ECOMMERCE",
  "REAL_ESTATE",
  "AUTO",
  "EDTECH",
  "OTHER",
] as const;

export interface AdvertisersFirewallTabProps {
  advertisers: readonly AdvertiserRow[];
  onEmergencyKillAdvertiser: (adv: AdvertiserRow) => void;
  onStatus: (msg: string) => void;
}

export function AdvertisersFirewallTab({
  advertisers,
  onEmergencyKillAdvertiser,
  onStatus,
}: AdvertisersFirewallTabProps) {
  const [clientName, setClientName] = useState("");
  const [vertical, setVertical] = useState<string>("FINTECH");
  const [enKeywords, setEnKeywords] = useState("Nagad, Rocket, Upay");
  const [bnKeywords, setBnKeywords] = useState("নগদ, রকেট, উপায়");
  const [saving, setSaving] = useState(false);

  // Built-in Test Firewall Simulator using real `@newspulse/ad-decision-engine` logic!
  const [simHeadline, setSimHeadline] = useState("নগদের নতুন ক্যাশ-আউট অফারে বাজারে তীব্র প্রতিযোগিতা");

  const simulation = useMemo(() => {
    const mockFlights: AdFlightCandidate[] = advertisers.map((adv) => ({
      id: adv.id,
      campaign_id: adv.id,
      creative_kit_id: adv.id,
      advertiser: {
        id: adv.id,
        client_name: adv.clientName,
        competitor_block_keywords: adv.competitorBlockKeywords,
        competitor_block_keywords_bn: adv.competitorBlockKeywordsBn,
        active_status: adv.activeStatus,
      },
      creative_kit: {
        id: adv.id,
        advertiser_id: adv.id,
        logo_on_dark_svg_url: "https://cdn.newspulse.dev/dark.svg",
        logo_on_light_svg_url: "https://cdn.newspulse.dev/light.svg",
        logo_mono_svg_url: "https://cdn.newspulse.dev/mono.svg",
        brand_accent_hex: "#E2136E",
        surface_tint_hex: "#181C24",
        lockup_label_en: "PRESENTED BY",
        lockup_label_bn: "পরিবেশনায়",
        clearspace_px: 16,
        max_logo_height_px: 44,
      },
      inventory_format: "FOOTER_RIBBON",
      target_brand_ids: [],
      target_platforms: [],
      included_categories: ["ALL"],
      excluded_categories: [],
      priority_tier: 2,
      sov_weight: 100,
      start_at_bst: "2026-01-01T00:00:00+06:00",
      end_at_bst: "2027-01-01T00:00:00+06:00",
      daily_post_cap: null,
      today_delivered_count: 0,
      total_post_cap: null,
      delivered_posts: 0,
      delivered_last_7d: 0,
      last_served_at: null,
      status: "ACTIVE",
    }));

    return applyCompetitorFirewall(mockFlights, { canonical_headline: simHeadline });
  }, [advertisers, simHeadline]);

  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    void upsertAdvertiserAction({
      clientName,
      industryVertical: vertical,
      competitorBlockKeywords: enKeywords.split(","),
      competitorBlockKeywordsBn: bnKeywords.split(","),
    })
      .then(() => {
        setClientName("");
        onStatus(`Saved advertiser "${clientName.trim()}".`);
      })
      .catch((err: unknown) => {
        onStatus(err instanceof Error ? err.message : "Failed to save advertiser.");
      })
      .finally(() => setSaving(false));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        {/* Advertiser Roster */}
        <section className="overflow-hidden rounded-md border border-white/8 bg-[#0F1115]">
          <div className="border-b border-white/8 px-4 py-3 text-xs font-medium text-zinc-300">
            PR Advertisers ({advertisers.length})
          </div>
          {advertisers.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              No advertisers configured yet. Add one on the right.
            </div>
          ) : (
            <ul className="divide-y divide-white/8">
              {advertisers.map((adv) => (
                <li key={adv.id} className="space-y-2.5 px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-100">{adv.clientName}</span>
                      <Badge variant="neutral">{adv.industryVertical}</Badge>
                      <Badge variant={adv.activeStatus ? "emerald" : "crimson"}>
                        {adv.activeStatus ? "ACTIVE" : "PAUSED"}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => onEmergencyKillAdvertiser(adv)}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Emergency Pause
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                    {adv.competitorBlockKeywords.map((kw) => (
                      <span
                        key={`en-${kw}`}
                        className="rounded-sm border border-white/10 bg-zinc-950 px-1.5 py-0.5 text-zinc-300"
                      >
                        EN: {kw}
                      </span>
                    ))}
                    {adv.competitorBlockKeywordsBn.map((kw) => (
                      <span
                        key={`bn-${kw}`}
                        className="rounded-sm border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-amber-200"
                      >
                        BN: {kw}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Built-in Test Firewall Simulator */}
        <section className="rounded-md border border-white/8 bg-[#0F1115] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
            Test Firewall Simulator (Live Engine)
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            Paste any Bangla or English headline to test possessive suffixes (e.g., নগদের, নগদ-এর,
            রকেটের) against active blocklists.
          </p>
          <input
            type="text"
            value={simHeadline}
            onChange={(e) => setSimHeadline(e.target.value)}
            aria-label="Sample news headline for firewall simulation"
            className="mt-3 h-9 w-full rounded-sm border border-white/10 bg-zinc-950 px-3 text-sm text-zinc-100"
          />

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {simulation.eligibleFlights.map((f) => (
              <div
                key={`allow-${f.id}`}
                className="flex items-center justify-between rounded-sm border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  {f.advertiser.client_name}
                </span>
                <Badge variant="emerald">ALLOWED</Badge>
              </div>
            ))}
            {simulation.blockedFlights.map((b) => (
              <div
                key={`block-${b.flightId}`}
                className="flex items-center justify-between rounded-sm border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <X className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                  {b.advertiserName}
                </span>
                <Badge variant="crimson">BLOCKED: {b.matchedKeyword}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Add Advertiser Form */}
      <form
        onSubmit={handleCreate}
        className="h-fit space-y-3 rounded-md border border-white/8 bg-[#0F1115] p-4"
      >
        <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
          Add PR Advertiser
        </p>
        <label className="block space-y-1 text-xs text-zinc-300">
          <span>Client Name</span>
          <input
            required
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="e.g., bKash"
            className="h-9 w-full rounded-sm border border-white/10 bg-zinc-950 px-2.5 text-sm text-zinc-100"
          />
        </label>
        <label className="block space-y-1 text-xs text-zinc-300">
          <span>Industry Vertical</span>
          <select
            value={vertical}
            onChange={(e) => setVertical(e.target.value)}
            className="h-9 w-full rounded-sm border border-white/10 bg-zinc-950 px-2.5 text-xs text-zinc-100"
          >
            {VERTICALS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs text-zinc-300">
          <span>Blocked Competitor Keywords (EN, comma-separated)</span>
          <input
            value={enKeywords}
            onChange={(e) => setEnKeywords(e.target.value)}
            className="h-9 w-full rounded-sm border border-white/10 bg-zinc-950 px-2.5 font-mono text-xs text-zinc-100"
          />
        </label>
        <label className="block space-y-1 text-xs text-zinc-300">
          <span>Blocked Competitor Keywords (BN, comma-separated)</span>
          <input
            value={bnKeywords}
            onChange={(e) => setBnKeywords(e.target.value)}
            className="h-9 w-full rounded-sm border border-white/10 bg-zinc-950 px-2.5 text-xs text-zinc-100"
          />
        </label>
        <Button type="submit" size="sm" disabled={saving} className="w-full">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? "Saving..." : "Save Advertiser"}
        </Button>
      </form>
    </div>
  );
}
