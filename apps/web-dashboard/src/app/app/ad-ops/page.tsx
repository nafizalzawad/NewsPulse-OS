import { AdOpsWorkspace } from "@/components/ad-ops/ad-ops-workspace";
import { fetchAdOpsSnapshot } from "@/lib/ad-ops/queries";
import { getActiveOrgContext } from "@/lib/auth/org-context";

export const dynamic = "force-dynamic";

export default async function AdOpsPage() {
  const ctx = await getActiveOrgContext();
  const snapshot = await fetchAdOpsSnapshot(ctx.orgId);

  return <AdOpsWorkspace initialSnapshot={snapshot} />;
}
