import { Badge } from "@/components/ui/badge";
import { getActiveOrgContext } from "@/lib/auth/org-context";

export const dynamic = "force-dynamic";

export default async function DesignStudioPage() {
  const ctx = await getActiveOrgContext();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-end justify-between border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Design DNA Studio
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            6-Platform Preview Matrix & Token Versioning
          </h1>
        </div>
        <Badge variant="neutral">Org: {ctx.orgSlug}</Badge>
      </div>
      <div className="rounded-md border border-white/8 bg-[#0F1115] p-6 text-sm text-zinc-400">
        Connected to <span className="font-mono text-zinc-200">{ctx.brands.length}</span> active
        brand(s). Token editor & live HarfBuzz preview matrix mount here.
      </div>
    </div>
  );
}
