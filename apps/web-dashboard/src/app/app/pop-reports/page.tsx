import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext } from "@/lib/auth/org-context";

export const dynamic = "force-dynamic";

export default async function PopReportsPage() {
  const ctx = await getActiveOrgContext();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-end justify-between border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Proof-of-Performance
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            Client Billing & Immutable Ledger Exports
          </h1>
        </div>
        <Badge variant="neutral">Org: {ctx.orgName}</Badge>
      </div>
      <div className="rounded-md border border-white/8 bg-[#0F1115] p-6 text-sm text-zinc-400">
        Immutable `ad_delivery_ledger` client statements and PDF/CSV exports mount here.
      </div>
    </div>
  );
}
