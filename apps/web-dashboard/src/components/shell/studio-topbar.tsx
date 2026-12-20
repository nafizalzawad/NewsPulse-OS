"use client";

import { Building2, Command, Layers } from "lucide-react";
import { useTransition } from "react";
import { switchActiveBrandAction, switchActiveOrgAction } from "@/app/actions/context";
import { BstClock } from "@/components/shell/bst-clock";
import type { BrandSummary, OrgMembershipSummary } from "@/lib/auth/org-context";

export interface StudioTopbarProps {
  orgId: string;
  memberships: OrgMembershipSummary[];
  brands: BrandSummary[];
  activeBrandId: string | null;
  initialBstClock: string;
  onOpenCommandPalette: () => void;
}

export function StudioTopbar({
  orgId,
  memberships,
  brands,
  activeBrandId,
  initialBstClock,
  onOpenCommandPalette,
}: StudioTopbarProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-[#0F1115] px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <label className="flex items-center gap-1.5 rounded-sm border border-white/10 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span className="sr-only">Active organization</span>
          <select
            value={orgId}
            disabled={isPending}
            onChange={(e) => {
              const nextOrgId = e.target.value;
              startTransition(() => {
                void switchActiveOrgAction(nextOrgId);
              });
            }}
            className="bg-transparent pr-1 text-xs font-medium text-zinc-100 focus:outline-none"
          >
            {memberships.map((m) => (
              <option key={m.orgId} value={m.orgId} className="bg-zinc-950 text-zinc-100">
                {m.orgName} ({m.role})
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 rounded-sm border border-white/10 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
          <Layers className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span className="sr-only">Brand filter</span>
          <select
            value={activeBrandId ?? "ALL"}
            disabled={isPending}
            onChange={(e) => {
              const nextBrandId = e.target.value;
              startTransition(() => {
                void switchActiveBrandAction(nextBrandId);
              });
            }}
            className="bg-transparent pr-1 text-xs font-medium text-zinc-100 focus:outline-none"
          >
            <option value="ALL" className="bg-zinc-950 text-zinc-100">
              All Brands ({brands.length})
            </option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id} className="bg-zinc-950 text-zinc-100">
                {brand.name} [{brand.languageMode}]
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="hidden sm:block">
          <BstClock initialLabel={initialBstClock} />
        </div>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Command Palette"
          className="inline-flex items-center gap-2 rounded-sm border border-white/10 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-white/20 hover:bg-zinc-900 hover:text-zinc-100"
        >
          <Command className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
          <span className="hidden md:inline">Jump</span>
          <kbd className="rounded-sm border border-white/10 bg-zinc-900 px-1 py-0.5 font-mono text-[10px] text-zinc-400">
            Ctrl K
          </kbd>
        </button>
      </div>
    </header>
  );
}
