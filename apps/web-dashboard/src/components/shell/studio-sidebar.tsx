"use client";

import {
  Activity,
  FileSpreadsheet,
  LayoutGrid,
  LogOut,
  Megaphone,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import type { SidebarBadgeCounts } from "@/lib/auth/org-context";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  badgeKey?: keyof SidebarBadgeCounts;
  badgeTone?: "emerald" | "amber" | "crimson";
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    label: "Newsroom Hub",
    href: "/app/newsroom",
    icon: Newspaper,
    badgeKey: "pendingApprovals",
    badgeTone: "emerald",
  },
  {
    label: "Design DNA Studio",
    href: "/app/design-studio",
    icon: LayoutGrid,
  },
  {
    label: "PR Ad-Ops Console",
    href: "/app/ad-ops",
    icon: Megaphone,
    badgeKey: "activeAdFlights",
    badgeTone: "amber",
  },
  {
    label: "Proof-of-Performance",
    href: "/app/pop-reports",
    icon: FileSpreadsheet,
  },
  {
    label: "Sources & Health",
    href: "/app/system",
    icon: Activity,
    badgeKey: "degradedSources",
    badgeTone: "crimson",
  },
];

export interface StudioSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  badges: SidebarBadgeCounts;
  userEmail: string;
  role: string;
}

export function StudioSidebar({
  collapsed,
  onToggleCollapse,
  badges,
  userEmail,
  role,
}: StudioSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Primary studio navigation"
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-white/8 bg-[#0C0E12] transition-[width] duration-150",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className="flex h-14 items-center justify-between border-b border-white/8 px-3">
        {!collapsed ? (
          <Link href="/app/newsroom" className="flex items-center gap-2 overflow-hidden">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-emerald-500/40 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-400">
              NP
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-zinc-100">
              NewsPulse OS
            </span>
          </Link>
        ) : (
          <span className="mx-auto flex h-7 w-7 items-center justify-center rounded-sm border border-emerald-500/40 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-400">
            NP
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "rounded-sm p-1.5 text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100",
            collapsed ? "hidden" : "inline-flex",
          )}
        >
          <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {collapsed ? (
        <div className="flex justify-center border-b border-white/8 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="rounded-sm p-1.5 text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <nav className="flex-1 space-y-1 p-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const count = item.badgeKey ? badges[item.badgeKey] : 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "group flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "border border-white/10 bg-white/8 text-zinc-100"
                  : "border border-transparent text-zinc-400 hover:bg-white/5 hover:text-zinc-100",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-emerald-400" : "text-zinc-400 group-hover:text-zinc-200",
                  )}
                  aria-hidden={true}
                />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </span>

              {!collapsed && count > 0 ? (
                <span
                  className={cn(
                    "ml-2 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                    item.badgeTone === "crimson"
                      ? "border-red-500/40 bg-red-500/15 text-red-300"
                      : item.badgeTone === "amber"
                        ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                        : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
                  )}
                >
                  {count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/8 p-3">
        {!collapsed ? (
          <div className="mb-2.5 space-y-0.5">
            <p className="truncate text-xs font-medium text-zinc-200">{userEmail}</p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              {role}
            </p>
          </div>
        ) : null}
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            aria-label="Sign out"
            className={cn(
              "flex w-full items-center gap-2 rounded-md border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:bg-zinc-900 hover:text-zinc-100",
              collapsed ? "justify-center px-0" : "",
            )}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!collapsed ? <span>Sign out</span> : null}
          </button>
        </form>
      </div>
    </aside>
  );
}
