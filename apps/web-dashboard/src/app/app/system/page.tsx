import { SystemControlPlane } from "@/components/system/system-control-plane";
import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext, getSidebarBadgeCounts } from "@/lib/auth/org-context";
import {
  computeDaysUntilExpiry,
  type SystemOAuthRow,
  type SystemQueueMetric,
  type SystemSourceRow,
  type SystemSpendMeter,
} from "@/lib/system-health";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const DEFAULT_QUEUES: SystemQueueMetric[] = [
  { queue: "ingest-sources", waiting: 0, active: 0, failed: 0 },
  { queue: "cluster-articles", waiting: 0, active: 0, failed: 0 },
  { queue: "generate-editorial", waiting: 0, active: 0, failed: 0 },
  { queue: "dead-letter", waiting: 0, active: 0, failed: 0, latestFailedJobId: null },
];

const DEFAULT_SPEND_METERS: SystemSpendMeter[] = [
  { provider: "llm", label: "LLM Synthesis & Audit", spentUsd: 0, softCapUsd: 8, hardCapUsd: 10 },
  { provider: "firecrawl", label: "Firecrawl Scraping", spentUsd: 0, softCapUsd: 4, hardCapUsd: 5 },
];

export default async function SystemHealthPage() {
  const ctx = await getActiveOrgContext();
  const [badges, supabase] = await Promise.all([
    getSidebarBadgeCounts(ctx.orgId),
    createSupabaseServerClient(),
  ]);

  const [sourcesRes, oauthRes] = await Promise.all([
    supabase
      .from("news_sources")
      .select("id, name, domain, language, consecutive_failures, last_fetched_at, is_active")
      .eq("org_id", ctx.orgId)
      .order("consecutive_failures", { ascending: false }),
    supabase
      .from("social_accounts_public")
      .select("id, platform, account_name, status, token_expires_at, last_rotated_at")
      .eq("org_id", ctx.orgId)
      .order("token_expires_at", { ascending: true }),
  ]);

  const sources: SystemSourceRow[] = (
    (sourcesRes.data ?? []) as Array<{
      id: string;
      name: string;
      domain: string;
      language: string;
      consecutive_failures: number;
      last_fetched_at: string | null;
      is_active: boolean;
    }>
  ).map((s) => ({
    id: s.id,
    name: s.name,
    domain: s.domain,
    language: s.language,
    consecutiveFailures: s.consecutive_failures,
    lastFetchedAt: s.last_fetched_at,
    isActive: s.is_active,
  }));

  const oauthAccounts: SystemOAuthRow[] = (
    (oauthRes.data ?? []) as Array<{
      id: string;
      platform: string;
      account_name: string;
      status: string;
      token_expires_at: string | null;
      last_rotated_at: string | null;
    }>
  ).map((a) => ({
    id: a.id,
    platform: a.platform,
    accountName: a.account_name,
    status: a.status,
    tokenExpiresAt: a.token_expires_at,
    lastRotatedAt: a.last_rotated_at,
    daysUntilExpiry: computeDaysUntilExpiry(a.token_expires_at),
  }));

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
      <SystemControlPlane
        queues={DEFAULT_QUEUES}
        initialSpendMeters={DEFAULT_SPEND_METERS}
        sources={sources}
        oauthAccounts={oauthAccounts}
        initialMasterPaused={false}
      />
    </div>
  );
}
