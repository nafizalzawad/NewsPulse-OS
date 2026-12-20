"use client";

import { Download, ExternalLink, FileSpreadsheet, FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { computePopKpis } from "@/lib/pop-reports/metrics-and-export";
import type { PopReportData } from "@/lib/pop-reports/types";

export function PopReportsWorkspace({ initialData }: { initialData: PopReportData }) {
  const [advertiserId, setAdvertiserId] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [platform, setPlatform] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const filteredRows = useMemo(
    () =>
      initialData.rows.filter((r) => {
        if (advertiserId && r.advertiserId !== advertiserId) return false;
        if (campaignId && r.campaignId !== campaignId) return false;
        if (brandId && r.brandId !== brandId) return false;
        if (platform && r.platform !== platform) return false;
        return true;
      }),
    [advertiserId, brandId, campaignId, initialData.rows, platform],
  );

  const kpis = useMemo(() => {
    const uniqueCampaigns = new Map<string, number>();
    for (const r of filteredRows) {
      uniqueCampaigns.set(r.campaignId, r.contractedValueBdt);
    }
    const contractedValueBdt = Array.from(uniqueCampaigns.values()).reduce((s, n) => s + n, 0);
    return computePopKpis({
      rows: filteredRows,
      contractedPosts: initialData.kpis.contractedPosts,
      contractedValueBdt,
      totalOrgDeliveries: initialData.totalOrgDeliveries,
    });
  }, [filteredRows, initialData.kpis.contractedPosts, initialData.totalOrgDeliveries]);

  const csvQuery = useMemo(() => {
    const sp = new URLSearchParams();
    if (advertiserId) sp.set("advertiserId", advertiserId);
    if (campaignId) sp.set("campaignId", campaignId);
    if (brandId) sp.set("brandId", brandId);
    if (platform) sp.set("platform", platform);
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
  }, [advertiserId, brandId, campaignId, platform]);

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/pop-reports/export-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(advertiserId ? { advertiserId } : {}),
          ...(campaignId ? { campaignId } : {}),
          ...(brandId ? { brandId } : {}),
          ...(platform ? { platform } : {}),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setStatusMsg(err.message ?? "PDF export unavailable (configure RENDER_SERVICE_URL).");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "newspulse-pop-report.pdf";
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("Agency HarfBuzz PDF report downloaded.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Proof-of-Performance
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            Client Billing & Immutable Ledger Reports
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/pop-reports/export-csv${csvQuery}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-zinc-900 px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-zinc-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Export CSV (UTF-8 BOM)
          </a>
          <Button size="sm" disabled={exportingPdf} onClick={() => void handleExportPdf()}>
            {exportingPdf ? (
              <Download className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {exportingPdf ? "Generating PDF..." : "Export Agency PDF"}
          </Button>
        </div>
      </div>

      {statusMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-sm border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
        >
          {statusMsg}
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="grid gap-2.5 rounded-md border border-white/8 bg-[#0F1115] p-3 sm:grid-cols-2 lg:grid-cols-4">
        <select
          aria-label="Filter by advertiser"
          value={advertiserId}
          onChange={(e) => setAdvertiserId(e.target.value)}
          className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 text-xs text-zinc-100"
        >
          <option value="">All Advertisers</option>
          {initialData.options.advertisers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by campaign"
          value={campaignId}
          onChange={(e) => setCampaignId(e.target.value)}
          className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 text-xs text-zinc-100"
        >
          <option value="">All Campaigns</option>
          {initialData.options.campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by brand"
          value={brandId}
          onChange={(e) => setBrandId(e.target.value)}
          className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 text-xs text-zinc-100"
        >
          <option value="">All Brands</option>
          {initialData.options.brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by platform"
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 text-xs text-zinc-100"
        >
          <option value="">All Platforms</option>
          {initialData.options.platforms.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {/* Executive KPI Summary Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          { label: "Delivered", val: String(kpis.totalDelivered) },
          { label: "Fulfillment", val: `${kpis.fulfillmentPct}%` },
          { label: "Reach (24h)", val: kpis.totalReach24h.toLocaleString("en-US") },
          { label: "Impressions (48h)", val: kpis.totalImpressions48h.toLocaleString("en-US") },
          { label: "Engagements", val: kpis.totalEngagements48h.toLocaleString("en-US") },
          {
            label: "Eff. CPM (BDT)",
            val: kpis.effectiveCpmBdt !== null ? `৳${kpis.effectiveCpmBdt}` : "—",
          },
          { label: "SoV Achieved", val: `${kpis.sovAchievedPct}%` },
        ].map((card) => (
          <div key={card.label} className="rounded-md border border-white/8 bg-[#0F1115] p-3">
            <p className="text-[11px] text-zinc-400">{card.label}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-100 tabular-nums">
              {card.val}
            </p>
          </div>
        ))}
      </div>

      {/* Proof Gallery Table */}
      <section className="overflow-hidden rounded-md border border-white/8 bg-[#0F1115]">
        <div className="border-b border-white/8 px-4 py-3 text-xs font-medium text-zinc-300">
          Immutable Delivery Ledger ({filteredRows.length} rows)
        </div>
        {filteredRows.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-zinc-400">
            No sponsored deliveries match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/8 bg-zinc-950 font-mono text-[10px] uppercase text-zinc-400">
                <tr>
                  <th className="px-3 py-2.5">Proof</th>
                  <th className="px-3 py-2.5">Advertiser / Headline</th>
                  <th className="px-3 py-2.5">Platform</th>
                  <th className="px-3 py-2.5">Published (BST)</th>
                  <th className="px-3 py-2.5 text-right">Reach 24h</th>
                  <th className="px-3 py-2.5 text-right">Imp 48h</th>
                  <th className="px-3 py-2.5 text-right">Eng 48h</th>
                  <th className="px-3 py-2.5">Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2">
                      <img
                        src={row.renderedAssetR2Url}
                        alt={row.headline}
                        className="h-12 w-10 rounded-xs border border-white/10 bg-zinc-950 object-cover"
                      />
                    </td>
                    <td className="max-w-xs px-3 py-2 font-sans">
                      <p className="text-xs font-semibold text-zinc-100">{row.advertiserName}</p>
                      <p className="truncate text-[11px] text-zinc-300">{row.headline}</p>
                      {row.livePostUrl ? (
                        <a
                          href={row.livePostUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400 hover:underline"
                        >
                          Live Post <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="neutral">{row.platform}</Badge>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-zinc-400">{row.publishedAtBst}</td>
                    <td className="px-3 py-2 text-right text-zinc-200">
                      {row.reach24h.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-2 text-right text-zinc-200">
                      {row.impressions48h.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-2 text-right text-zinc-200">
                      {row.engagement48h.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-2 text-[10px] text-zinc-400">
                      {row.verifiedHash.slice(0, 12)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
