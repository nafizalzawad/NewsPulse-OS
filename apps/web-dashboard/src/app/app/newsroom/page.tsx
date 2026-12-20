import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext, getSidebarBadgeCounts } from "@/lib/auth/org-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface PostSummaryRow {
  id: string;
  risk_tier: string;
  approval_status: string;
  created_at: string;
  editorial_payload_jsonb: { headline?: string; kicker?: string } | null;
}

export default async function NewsroomHubPage() {
  const ctx = await getActiveOrgContext();
  const supabase = await createSupabaseServerClient();

  let postsQuery = supabase
    .from("generated_posts")
    .select("id, risk_tier, approval_status, created_at, editorial_payload_jsonb")
    .eq("org_id", ctx.orgId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (ctx.activeBrandId) {
    postsQuery = postsQuery.eq("brand_id", ctx.activeBrandId);
  }

  const [badges, postsRes] = await Promise.all([getSidebarBadgeCounts(ctx.orgId), postsQuery]);
  const posts = (postsRes.data ?? []) as PostSummaryRow[];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Newsroom Hub
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            Live Approval Queue & Fact-Audit Desk
          </h1>
        </div>
        <Badge variant="emerald">Pending: {badges.pendingApprovals}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-md border border-white/8 bg-[#0F1115] p-4">
          <p className="text-xs text-zinc-400">Pending Drafts</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-100">
            {badges.pendingApprovals}
          </p>
        </div>
        <div className="rounded-md border border-white/8 bg-[#0F1115] p-4">
          <p className="text-xs text-zinc-400">Active Brands</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-100">
            {ctx.brands.length}
          </p>
        </div>
        <div className="rounded-md border border-white/8 bg-[#0F1115] p-4">
          <p className="text-xs text-zinc-400">Organization Role</p>
          <p className="mt-2 font-mono text-xl font-semibold text-emerald-400">{ctx.role}</p>
        </div>
      </div>

      <section className="overflow-hidden rounded-md border border-white/8 bg-[#0F1115]">
        <div className="border-b border-white/8 px-4 py-3 text-xs font-medium text-zinc-300">
          Recent Generated Posts ({ctx.orgName})
        </div>
        {posts.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-zinc-400">
            No generated posts queued for {ctx.orgName} yet. Run the pipeline worker to populate
            drafts.
          </div>
        ) : (
          <ul className="divide-y divide-white/8">
            {posts.map((post) => (
              <li
                key={post.id}
                className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-zinc-100">
                    {post.editorial_payload_jsonb?.headline ?? post.id}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                    {post.editorial_payload_jsonb?.kicker ?? "DRAFT"} · {post.created_at}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge
                    variant={
                      post.risk_tier === "TIER_3_MANDATORY_HITL"
                        ? "crimson"
                        : post.risk_tier === "TIER_2_SOFT_REVIEW"
                          ? "amber"
                          : "emerald"
                    }
                  >
                    {post.risk_tier}
                  </Badge>
                  <Badge variant="neutral">{post.approval_status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
