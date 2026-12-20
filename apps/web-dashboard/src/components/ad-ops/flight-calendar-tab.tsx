"use client";

import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { FlightRow } from "@/lib/ad-ops/types";

export interface FlightCalendarTabProps {
  flights: readonly FlightRow[];
  total7dDeliveries: number;
  onEmergencyKillFlight: (flight: FlightRow) => void;
}

function formatBstShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function tierColor(tier: 1 | 2 | 3) {
  if (tier === 1) return { badge: "crimson" as const, bar: "bg-red-500/80", label: "P1 FLASH" };
  if (tier === 2) return { badge: "amber" as const, bar: "bg-amber-500/80", label: "P2 DIRECT" };
  return { badge: "emerald" as const, bar: "bg-emerald-500/80", label: "P3 HOUSE" };
}

export function FlightCalendarTab({
  flights,
  total7dDeliveries,
  onEmergencyKillFlight,
}: FlightCalendarTabProps) {
  const activeWeightSum = flights
    .filter((f) => f.status === "ACTIVE" && f.priorityTier === 2)
    .reduce((sum, f) => sum + f.sovWeight, 0);

  return (
    <section className="overflow-hidden rounded-md border border-white/8 bg-[#0F1115]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-4 py-3">
        <p className="text-xs font-medium text-zinc-300">
          BST (`Asia/Dhaka`) Flight Calendar & SoV Pacing Meters
        </p>
        <Badge variant="neutral">7d Ledger Deliveries: {total7dDeliveries}</Badge>
      </div>

      {flights.length === 0 ? (
        <div className="p-8 text-center text-xs text-zinc-400">No ad flights scheduled yet.</div>
      ) : (
        <div className="divide-y divide-white/8">
          {flights.map((flight) => {
            const tier = tierColor(flight.priorityTier);
            const capPct =
              flight.totalPostCap && flight.totalPostCap > 0
                ? Math.min(100, Math.round((flight.deliveredPosts / flight.totalPostCap) * 100))
                : 0;
            const targetSov =
              flight.priorityTier === 2 && activeWeightSum > 0
                ? Math.round((flight.sovWeight / activeWeightSum) * 100)
                : flight.sovWeight;
            const actualSov =
              total7dDeliveries > 0
                ? Math.round((flight.deliveredLast7d / total7dDeliveries) * 100)
                : 0;

            return (
              <div key={flight.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={tier.badge}>{tier.label}</Badge>
                    <span className="text-sm font-semibold text-zinc-100">
                      {flight.advertiserName} · {flight.campaignTitle}
                    </span>
                    <Badge
                      variant={
                        flight.status === "ACTIVE"
                          ? "emerald"
                          : flight.status === "PAUSED"
                            ? "crimson"
                            : "neutral"
                      }
                    >
                      {flight.status}
                    </Badge>
                  </div>

                  {flight.status === "ACTIVE" ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => onEmergencyKillFlight(flight)}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      EMERGENCY PAUSE
                    </Button>
                  ) : null}
                </div>

                {/* Gantt-style BST Window Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10px] text-zinc-400 tabular-nums">
                    <span>{formatBstShort(flight.startAtBst)} BST</span>
                    <span>{flight.inventoryFormat}</span>
                    <span>{formatBstShort(flight.endAtBst)} BST</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className={`h-full rounded-full ${tier.bar}`}
                      style={{ width: `${Math.max(12, capPct)}%` }}
                    />
                  </div>
                </div>

                {/* SoV & Cap Pacing Readouts */}
                <div className="grid gap-2 font-mono text-[11px] tabular-nums sm:grid-cols-3">
                  <div className="rounded-sm border border-white/8 bg-zinc-950 px-3 py-2">
                    <span className="block text-[10px] text-zinc-400">Delivered / Cap</span>
                    <span className="text-zinc-100">
                      {flight.deliveredPosts} / {flight.totalPostCap ?? "∞"} ({capPct}%)
                    </span>
                  </div>
                  <div className="rounded-sm border border-white/8 bg-zinc-950 px-3 py-2">
                    <span className="block text-[10px] text-zinc-400">Daily Cap</span>
                    <span className="text-zinc-100">{flight.dailyPostCap ?? "Unlimited"}</span>
                  </div>
                  <div className="rounded-sm border border-white/8 bg-zinc-950 px-3 py-2">
                    <span className="block text-[10px] text-zinc-400">Actual 7d vs Target SoV</span>
                    <span className="text-emerald-300">
                      {actualSov}% / {targetSov}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
