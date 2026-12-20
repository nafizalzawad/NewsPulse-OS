import { NextResponse, type NextRequest } from "next/server";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { buildPopCsv } from "@/lib/pop-reports/metrics-and-export";
import { fetchPopReportData } from "@/lib/pop-reports/queries";

export async function GET(request: NextRequest) {
  let ctx;
  try {
    ctx = await getActiveOrgContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const adv = sp.get("advertiserId") ?? undefined;
  const camp = sp.get("campaignId") ?? undefined;
  const brand = sp.get("brandId") ?? undefined;
  const platform = sp.get("platform") ?? undefined;

  const data = await fetchPopReportData(ctx.orgId, {
    ...(adv ? { advertiserId: adv } : {}),
    ...(camp ? { campaignId: camp } : {}),
    ...(brand ? { brandId: brand } : {}),
    ...(platform ? { platform } : {}),
  });

  const csv = buildPopCsv(data.rows);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="newspulse-pop-report.csv"',
      "Cache-Control": "no-store",
    },
  });
}
