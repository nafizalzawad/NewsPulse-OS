import { Suspense, type ReactNode } from "react";
import { StudioShell } from "@/components/shell/studio-shell";
import { getActiveOrgContext, getSidebarBadgeCounts } from "@/lib/auth/org-context";
import { formatBstClock } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({ children }: { children: ReactNode }) {
  const context = await getActiveOrgContext();
  const badges = await getSidebarBadgeCounts(context.orgId);
  const initialBstClock = formatBstClock(new Date());

  return (
    <StudioShell context={context} badges={badges} initialBstClock={initialBstClock}>
      <Suspense
        fallback={
          <div className="space-y-4">
            <div className="h-7 w-56 animate-pulse rounded-sm bg-white/5" />
            <div className="grid gap-4 md:grid-cols-3">
              <div className="h-28 animate-pulse rounded-md border border-white/8 bg-[#0F1115]" />
              <div className="h-28 animate-pulse rounded-md border border-white/8 bg-[#0F1115]" />
              <div className="h-28 animate-pulse rounded-md border border-white/8 bg-[#0F1115]" />
            </div>
          </div>
        }
      >
        {children}
      </Suspense>
    </StudioShell>
  );
}
