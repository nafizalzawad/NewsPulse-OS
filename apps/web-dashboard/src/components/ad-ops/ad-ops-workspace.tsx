"use client";

import { CalendarClock, FileCode2, ShieldAlert, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentType } from "react";
import { emergencyKillSponsorAction } from "@/app/actions/ad-ops";
import { AdvertisersFirewallTab } from "@/components/ad-ops/advertisers-firewall-tab";
import { CreativeKitsTab } from "@/components/ad-ops/creative-kits-tab";
import { FlightCalendarTab } from "@/components/ad-ops/flight-calendar-tab";
import { KillSwitchModal } from "@/components/ad-ops/kill-switch-modal";
import { Button } from "@/components/ui/button";
import type { AdOpsSnapshot, AdvertiserRow, FlightRow } from "@/lib/ad-ops/types";
import { cn } from "@/lib/utils";

type AdOpsTab = "advertisers" | "kits" | "calendar" | "kill";

const TABS: ReadonlyArray<{
  id: AdOpsTab;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "advertisers", label: "Advertisers & Firewall", icon: Users },
  { id: "kits", label: "SVG Creative Kits", icon: FileCode2 },
  { id: "calendar", label: "BST Flight Calendar", icon: CalendarClock },
  { id: "kill", label: "Emergency Kill Switch", icon: ShieldAlert },
];

export function AdOpsWorkspace({ initialSnapshot }: { initialSnapshot: AdOpsSnapshot }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdOpsTab>("advertisers");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [killTarget, setKillTarget] = useState<{
    type: "advertiser" | "flight";
    id: string;
    label: string;
  } | null>(null);

  const handleConfirmKill = () => {
    if (!killTarget || busy) return;
    setBusy(true);
    setStatusBanner(null);
    void emergencyKillSponsorAction({
      targetType: killTarget.type,
      targetId: killTarget.id,
    })
      .then((res) => {
        setStatusBanner(
          `Paused ${res.pausedFlights} flight(s). Hot-rerender webhook ${res.hotRerenderDispatched ? "dispatched (Priority 1)" : "queued locally"}.`,
        );
        setKillTarget(null);
        router.refresh();
      })
      .catch((err: unknown) => {
        setStatusBanner(err instanceof Error ? err.message : "Kill switch failed.");
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            PR Ad-Ops Console
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100">
            Advertisers, SVG Kits, BST Flights & Kill Switch
          </h1>
        </div>
        {statusBanner ? (
          <span
            role="status"
            aria-live="polite"
            className="rounded-sm border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300"
          >
            {statusBanner}
          </span>
        ) : null}
      </div>

      {/* 4 Compound Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/8 pb-2" role="tablist">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors",
                isActive
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-white/10 bg-[#0F1115] text-zinc-400 hover:text-zinc-100",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden={true} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "advertisers" ? (
        <AdvertisersFirewallTab
          advertisers={initialSnapshot.advertisers}
          onEmergencyKillAdvertiser={(adv: AdvertiserRow) =>
            setKillTarget({ type: "advertiser", id: adv.id, label: adv.clientName })
          }
          onStatus={setStatusBanner}
        />
      ) : null}

      {activeTab === "kits" ? (
        <CreativeKitsTab creativeKits={initialSnapshot.creativeKits} />
      ) : null}

      {activeTab === "calendar" ? (
        <FlightCalendarTab
          flights={initialSnapshot.flights}
          total7dDeliveries={initialSnapshot.total7dDeliveries}
          onEmergencyKillFlight={(flight: FlightRow) =>
            setKillTarget({
              type: "flight",
              id: flight.id,
              label: `${flight.advertiserName} — ${flight.campaignTitle}`,
            })
          }
        />
      ) : null}

      {activeTab === "kill" ? (
        <section className="space-y-4 rounded-md border border-red-500/35 bg-red-500/5 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-red-200">
                Instant Emergency Pause Sponsor Kill Switch
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                Triggering an emergency pause atomically freezes matching flights in PostgreSQL and
                dispatches a Priority-1 <span className="font-mono">ad-hot-rerender</span> job to
                strip the sponsor from every pending draft in &lt; 5 seconds.
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {initialSnapshot.advertisers.map((adv) => (
              <div
                key={adv.id}
                className="flex items-center justify-between rounded-md border border-white/10 bg-[#0F1115] px-3.5 py-2.5"
              >
                <span className="text-sm font-medium text-zinc-100">{adv.clientName}</span>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    setKillTarget({ type: "advertiser", id: adv.id, label: adv.clientName })
                  }
                >
                  EMERGENCY PAUSE & STRIP PENDING
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <KillSwitchModal
        targetLabel={killTarget?.label ?? null}
        busy={busy}
        onCancel={() => setKillTarget(null)}
        onConfirm={handleConfirmKill}
      />
    </div>
  );
}
