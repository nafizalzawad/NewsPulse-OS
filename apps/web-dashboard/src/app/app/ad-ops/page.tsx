import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext, getSidebarBadgeCounts } from "@/lib/auth/org-context";

export const dynamic = "force-dynamic";

export default async function AdOpsPage() {
  const ctx = await getActiveOrgContext();
  const badges = await getSidebarBadgeCounts(ctx.orgId);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-end justify-between border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            PR Ad-Ops Console
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            Advertisers, Creative Kits, BST Flights & Kill Switch
          </h1>
        </div>
        <Badge variant="amber">Active Flights: {badges.activeAdFlights}</Badge>
      </div>
      <div className="rounded-md border border-white/8 bg-[#0F1115] p-6 text-sm text-zinc-400">
        Deterministic 6-step AdOps flight manager & Emergency Sponsor Kill controls mount here.
      </div>
    </div>
  );
}
