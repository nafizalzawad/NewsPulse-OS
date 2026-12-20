"use client";

import { useState, type ReactNode } from "react";
import { CommandPalette } from "@/components/shell/command-palette";
import { StudioSidebar } from "@/components/shell/studio-sidebar";
import { StudioTopbar } from "@/components/shell/studio-topbar";
import type { ActiveOrgContext, SidebarBadgeCounts } from "@/lib/auth/org-context";

export interface StudioShellProps {
  context: ActiveOrgContext;
  badges: SidebarBadgeCounts;
  initialBstClock: string;
  children: ReactNode;
}

export function StudioShell({ context, badges, initialBstClock, children }: StudioShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[#09090B] text-zinc-100">
      <StudioSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        badges={badges}
        userEmail={context.userEmail}
        role={context.role}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <StudioTopbar
          orgId={context.orgId}
          memberships={context.memberships}
          brands={context.brands}
          activeBrandId={context.activeBrandId}
          initialBstClock={initialBstClock}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
