"use client";

import { Clock, ShieldAlert, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { classifyPostTab, formatAgeMinutes } from "@/lib/newsroom/numeric-diff";
import type { NewsroomPostItem, NewsroomTab } from "@/lib/newsroom/types";
import { cn } from "@/lib/utils";

const TABS: ReadonlyArray<{ id: NewsroomTab; label: string }> = [
  { id: "pending", label: "Pending Review" },
  { id: "scheduled", label: "Scheduled / Published" },
  { id: "rejected", label: "Rejected / Failed" },
];

export interface QueuePaneProps {
  posts: readonly NewsroomPostItem[];
  activeTab: NewsroomTab;
  onTabChange: (tab: NewsroomTab) => void;
  selectedId: string | null;
  onSelect: (postId: string) => void;
}

function getRiskBadge(riskTier: NewsroomPostItem["riskTier"]) {
  if (riskTier === "TIER_3_MANDATORY_HITL") {
    return { variant: "crimson" as const, label: "TIER 3 HITL" };
  }
  if (riskTier === "TIER_2_SOFT_REVIEW") {
    return { variant: "amber" as const, label: "TIER 2 SOFT" };
  }
  return { variant: "emerald" as const, label: "TIER 1 READY" };
}

export function QueuePane({ posts, activeTab, onTabChange, selectedId, onSelect }: QueuePaneProps) {
  const counts: Record<NewsroomTab, number> = {
    pending: 0,
    scheduled: 0,
    rejected: 0,
  };
  for (const p of posts) {
    counts[classifyPostTab(p.approvalStatus)] += 1;
  }

  const visiblePosts = posts.filter((p) => classifyPostTab(p.approvalStatus) === activeTab);

  return (
    <section
      aria-label="Newsroom approval queue"
      className="flex min-h-0 flex-col overflow-hidden rounded-md border border-white/8 bg-[#0F1115]"
    >
      <div className="flex border-b border-white/8 bg-zinc-950/60" role="tablist">
        {TABS.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 border-b-2 px-2 py-2.5 text-[11px] font-medium transition-colors",
                isActive
                  ? "border-emerald-400 text-zinc-100"
                  : "border-transparent text-zinc-400 hover:text-zinc-200",
              )}
            >
              <span className="truncate">{tab.label}</span>
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto">
        {visiblePosts.length === 0 ? (
          <div className="px-4 py-12 text-center text-xs text-zinc-400">
            No items in this queue tab.
          </div>
        ) : (
          <ul className="divide-y divide-white/8">
            {visiblePosts.map((post) => {
              const risk = getRiskBadge(post.riskTier);
              const isSelected = post.id === selectedId;
              const activeAd = post.renderedPlatforms.some((r) => r.adActive);

              return (
                <li key={post.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(post.id)}
                    className={cn(
                      "w-full px-3.5 py-3 text-left transition-colors",
                      isSelected ? "bg-white/8" : "hover:bg-white/[0.04]",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <Badge variant={risk.variant}>{risk.label}</Badge>
                        <span className="font-mono text-[10px] uppercase text-zinc-400">
                          {post.brandSlug}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatAgeMinutes(post.createdAt)}
                      </span>
                    </div>

                    <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug text-zinc-100">
                      {post.editorialPayload.headline}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {post.corroborationCount}{" "}
                        {post.corroborationCount === 1 ? "source" : "sources"}
                      </span>

                      {!post.sponsorSafe ? (
                        <span className="inline-flex items-center gap-1 rounded-sm border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-300">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          TRAGEDY: AD STRIPPED
                        </span>
                      ) : activeAd ? (
                        <span className="inline-flex items-center gap-1 rounded-sm border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-300">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {post.factAudit.adDecisionTrace?.advertiserName ?? "SPONSORED"}
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
