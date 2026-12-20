import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext, getSidebarBadgeCounts } from "@/lib/auth/org-context";

export const dynamic = "force-dynamic";

export default async function SystemHealthPage() {
  const ctx = await getActiveOrgContext();
  const badges = await getSidebarBadgeCounts(ctx.orgId);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-end justify-between border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Sources & Pipeline Health
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            BD Feeds, Queue Depth & Daily AI Spend Meters
          </h1>
        </div>
        <Badge variant={badges.degradedSources > 0 ? "crimson" : "emerald"}>
          Degraded Feeds: {badges.degradedSources}
        </Badge>
      </div>
      <div className="rounded-md border border-white/8 bg-[#0F1115] p-6 text-sm text-zinc-400">
        Bangladeshi news source health, BullMQ queue depth, and Redis BST spend meters mount here.
      </div>
    </div>
  );
}
