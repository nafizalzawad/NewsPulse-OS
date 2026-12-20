import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { buildPopReportHtml } from "@/lib/pop-reports/metrics-and-export";
import { fetchPopReportData } from "@/lib/pop-reports/queries";

const ExportPdfSchema = z
  .object({
    advertiserId: z.string().optional(),
    campaignId: z.string().optional(),
    brandId: z.string().optional(),
    platform: z.string().optional(),
    clientName: z.string().optional(),
    campaignPeriodBst: z.string().optional(),
  })
  .strict();

/**
 * Agency-Branded PDF Deck Generator using Dockerized Playwright HarfBuzz (`POST /v2/render-pdf`)
 * so Bangla headlines inside billing reports render with zero broken glyphs.
 */
export async function POST(request: NextRequest) {
  let ctx;
  try {
    ctx = await getActiveOrgContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  let body;
  try {
    body = ExportPdfSchema.parse(await request.json());
  } catch (err) {
    return NextResponse.json(
      { error: "INVALID_REQUEST", message: err instanceof Error ? err.message : "Bad input" },
      { status: 400 },
    );
  }

  const data = await fetchPopReportData(ctx.orgId, {
    ...(body.advertiserId ? { advertiserId: body.advertiserId } : {}),
    ...(body.campaignId ? { campaignId: body.campaignId } : {}),
    ...(body.brandId ? { brandId: body.brandId } : {}),
    ...(body.platform ? { platform: body.platform } : {}),
  });

  const html = buildPopReportHtml({
    clientName: body.clientName ?? data.rows[0]?.advertiserName ?? ctx.orgName,
    campaignPeriodBst: body.campaignPeriodBst ?? "All Recorded BST Flights",
    kpis: data.kpis,
    rows: data.rows,
  });

  const renderServiceUrl = process.env["RENDER_SERVICE_URL"];
  const internalKey = process.env["RENDER_INTERNAL_SERVICE_KEY"];

  if (!renderServiceUrl || !internalKey) {
    return NextResponse.json(
      {
        error: "RENDER_SERVICE_NOT_CONFIGURED",
        message:
          "Configure RENDER_SERVICE_URL and RENDER_INTERNAL_SERVICE_KEY for HarfBuzz PDF export.",
        htmlPreview: html,
      },
      { status: 503 },
    );
  }

  const res = await fetch(`${renderServiceUrl.replace(/\/+$/, "")}/v2/render-pdf`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": internalKey,
    },
    body: JSON.stringify({ html, landscape: true }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return NextResponse.json(
      { error: "PDF_RENDER_FAILED", status: res.status, message: errText.slice(0, 200) },
      { status: 502 },
    );
  }

  const pdfBytes = await res.arrayBuffer();
  return new NextResponse(pdfBytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="newspulse-pop-report.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
