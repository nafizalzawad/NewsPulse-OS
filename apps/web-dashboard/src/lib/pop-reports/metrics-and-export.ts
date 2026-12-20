import type { PopKpiSummary, PopLedgerRow } from "@/lib/pop-reports/types";

export const UTF8_BOM = "\uFEFF";

/**
 * Pure KPI calculator for Proof-of-Performance client billing statements.
 */
export function computePopKpis(params: {
  rows: readonly PopLedgerRow[];
  contractedPosts: number;
  contractedValueBdt: number;
  totalOrgDeliveries: number;
}): PopKpiSummary {
  const totalDelivered = params.rows.length;
  const totalReach24h = params.rows.reduce((sum, r) => sum + (r.reach24h || 0), 0);
  const totalImpressions48h = params.rows.reduce((sum, r) => sum + (r.impressions48h || 0), 0);
  const totalEngagements48h = params.rows.reduce((sum, r) => sum + (r.engagement48h || 0), 0);

  const fulfillmentPct =
    params.contractedPosts > 0
      ? Number(((totalDelivered / params.contractedPosts) * 100).toFixed(1))
      : 0;

  const effectiveCpmBdt =
    totalImpressions48h > 0 && params.contractedValueBdt > 0
      ? Number((params.contractedValueBdt / (totalImpressions48h / 1000)).toFixed(2))
      : null;

  const sovAchievedPct =
    params.totalOrgDeliveries > 0
      ? Number(((totalDelivered / params.totalOrgDeliveries) * 100).toFixed(1))
      : 0;

  return {
    totalDelivered,
    contractedPosts: params.contractedPosts,
    fulfillmentPct,
    totalReach24h,
    totalImpressions48h,
    totalEngagements48h,
    effectiveCpmBdt,
    sovAchievedPct,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Mitigate spreadsheet formula injection while preserving Bangla/Unicode text intact.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generate RFC-4180 CSV prefixed with UTF-8 BOM so Microsoft Excel renders Bangla glyphs cleanly.
 */
export function buildPopCsv(rows: readonly PopLedgerRow[]): string {
  const headers = [
    "ledger_id",
    "advertiser",
    "campaign",
    "brand",
    "platform",
    "headline",
    "published_at_bst",
    "live_post_url",
    "rendered_asset_r2_url",
    "reach_24h",
    "impressions_48h",
    "engagement_48h",
    "verified_hash",
  ];

  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.advertiserName,
        row.campaignTitle,
        row.brandName,
        row.platform,
        row.headline,
        row.publishedAtBst,
        row.livePostUrl ?? "",
        row.renderedAssetR2Url,
        row.reach24h,
        row.impressions48h,
        row.engagement48h,
        row.verifiedHash,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Build agency-branded multi-page A4 landscape HTML document rendered by Playwright HarfBuzz
 * (`page.pdf()`) so Bangla headlines shape perfectly with `letter-spacing: 0`.
 */
export function buildPopReportHtml(params: {
  clientName: string;
  campaignPeriodBst: string;
  kpis: PopKpiSummary;
  rows: readonly PopLedgerRow[];
}): string {
  const chunks: PopLedgerRow[][] = [];
  for (let i = 0; i < params.rows.length; i += 6) {
    chunks.push(params.rows.slice(i, i + 6));
  }

  const proofPagesHtml = chunks
    .map((chunk, pageIdx) => {
      const cards = chunk
        .map(
          (row) => `
          <div class="proof-card">
            <div class="proof-meta">
              <span class="badge">${escapeHtml(row.platform)}</span>
              <span class="ts">${escapeHtml(row.publishedAtBst)}</span>
            </div>
            <p class="headline" lang="bn">${escapeHtml(row.headline)}</p>
            <div class="metrics">
              <span>Reach 24h: <strong>${row.reach24h.toLocaleString("en-US")}</strong></span>
              <span>Imp 48h: <strong>${row.impressions48h.toLocaleString("en-US")}</strong></span>
              <span>Eng: <strong>${row.engagement48h.toLocaleString("en-US")}</strong></span>
            </div>
            <p class="hash">Hash: ${escapeHtml(row.verifiedHash.slice(0, 16))}</p>
            ${row.livePostUrl ? `<p class="url">${escapeHtml(row.livePostUrl)}</p>` : ""}
          </div>`,
        )
        .join("\n");

      return `
      <section class="page proof-page">
        <header class="page-head">
          <h2>Visual Proof Ledger — Page ${pageIdx + 1} of ${chunks.length}</h2>
          <span>${escapeHtml(params.clientName)}</span>
        </header>
        <div class="proof-grid">${cards}</div>
      </section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>Proof-of-Performance Report — ${escapeHtml(params.clientName)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #111318;
      font-family: "Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif;
    }
    .headline, [lang="bn"] { letter-spacing: 0; line-height: 1.3; }
    .page { min-height: 180mm; display: flex; flex-direction: column; justify-content: space-between; }
    .cover {
      border-top: 6px solid #10b981;
      padding: 20px 8px 8px;
    }
    .eyebrow {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #059669;
      font-weight: 700;
      margin: 0 0 8px;
    }
    h1 { font-size: 32px; margin: 0 0 6px; }
    .period { font-size: 14px; color: #52525b; margin: 0 0 28px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 24px;
    }
    .kpi {
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 14px;
      background: #fafafa;
    }
    .kpi label { display: block; font-size: 11px; color: #52525b; margin-bottom: 6px; }
    .kpi strong { font-size: 24px; font-variant-numeric: tabular-nums; color: #09090b; }
    .proof-page { page-break-before: always; }
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 8px;
      margin-bottom: 14px;
    }
    .page-head h2 { margin: 0; font-size: 16px; }
    .proof-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
    }
    .proof-card {
      border: 1px solid #e4e4e7;
      border-radius: 6px;
      padding: 12px;
      background: #fafafa;
      font-size: 11px;
    }
    .proof-meta { display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 10px; color: #52525b; }
    .badge { font-weight: 700; color: #059669; }
    .headline { font-size: 13px; font-weight: 700; margin: 4px 0 8px; color: #09090b; }
    .metrics { display: flex; justify-content: space-between; gap: 4px; font-variant-numeric: tabular-nums; border-top: 1px solid #e4e4e7; padding-top: 6px; }
    .hash, .url { font-size: 9px; color: #71717a; margin: 4px 0 0; word-break: break-all; }
    footer { font-size: 10px; color: #71717a; border-top: 1px solid #e4e4e7; padding-top: 8px; }
  </style>
</head>
<body>
  <section class="page cover">
    <div>
      <p class="eyebrow">NewsPulse OS · Proof-of-Performance Billing Report</p>
      <h1>${escapeHtml(params.clientName)}</h1>
      <p class="period">Reporting Window (BST): ${escapeHtml(params.campaignPeriodBst)}</p>

      <div class="kpi-grid">
        <div class="kpi"><label>Posts Delivered</label><strong>${params.kpis.totalDelivered}</strong></div>
        <div class="kpi"><label>Fulfillment %</label><strong>${params.kpis.fulfillmentPct}%</strong></div>
        <div class="kpi"><label>Verified Reach (24h)</label><strong>${params.kpis.totalReach24h.toLocaleString("en-US")}</strong></div>
        <div class="kpi"><label>Impressions (48h)</label><strong>${params.kpis.totalImpressions48h.toLocaleString("en-US")}</strong></div>
        <div class="kpi"><label>Engagements (48h)</label><strong>${params.kpis.totalEngagements48h.toLocaleString("en-US")}</strong></div>
        <div class="kpi"><label>Effective CPM (BDT)</label><strong>${params.kpis.effectiveCpmBdt !== null ? `৳${params.kpis.effectiveCpmBdt}` : "—"}</strong></div>
        <div class="kpi"><label>Share-of-Voice Achieved</label><strong>${params.kpis.sovAchievedPct}%</strong></div>
        <div class="kpi"><label>Ledger Integrity</label><strong>SHA-256</strong></div>
      </div>
    </div>
    <footer>Immutable delivery proof compiled directly from PostgreSQL ad_delivery_ledger via Docker HarfBuzz Chromium.</footer>
  </section>
  ${proofPagesHtml}
</body>
</html>`;
}
