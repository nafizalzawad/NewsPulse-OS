import { PopReportsWorkspace } from "@/components/pop-reports/pop-reports-workspace";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { fetchPopReportData } from "@/lib/pop-reports/queries";

export const dynamic = "force-dynamic";

export default async function PopReportsPage() {
  const ctx = await getActiveOrgContext();
  const data = await fetchPopReportData(ctx.orgId, {
    ...(ctx.activeBrandId ? { brandId: ctx.activeBrandId } : {}),
  });

  return <PopReportsWorkspace initialData={data} />;
}
