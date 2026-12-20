"use client";

import type { BrandDesignTokens } from "@newspulse/shared-contracts";
import { Eye, Maximize2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  PREVIEW_SIX_ADAPTERS,
  STRESS_TEST_FIXTURES,
  type PreviewSponsorMode,
  type StressTestFixtureId,
} from "@/lib/design-studio/fixtures";
import { cn } from "@/lib/utils";

const ADAPTER_LABELS: Record<string, string> = {
  ig_magazine_4_5_v2: "Instagram 4:5",
  ig_carousel_4_5_v2: "IG Carousel 1+5",
  fb_feed_4_5_v2: "Facebook 4:5",
  li_editorial_paper_4_5_v2: "LinkedIn Paper 4:5",
  x_split_pane_16_9_v2: "X Split-Pane 16:9",
  story_vertical_9_16_v2: "Story Vertical 9:16",
};

export interface PreviewImageItem {
  adapterId: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface PreviewMatrixProps {
  tokens: BrandDesignTokens;
  fixtureId: StressTestFixtureId;
  onFixtureChange: (id: StressTestFixtureId) => void;
  sponsorMode: PreviewSponsorMode;
  onSponsorModeChange: (mode: PreviewSponsorMode) => void;
  safeZones: boolean;
  onToggleSafeZones: () => void;
  previews: readonly PreviewImageItem[];
  renderMode: "docker-harfbuzz" | "simulated" | "idle";
  loading: boolean;
  durationMs: number | null;
}

export function PreviewMatrix({
  tokens,
  fixtureId,
  onFixtureChange,
  sponsorMode,
  onSponsorModeChange,
  safeZones,
  onToggleSafeZones,
  previews,
  renderMode,
  loading,
  durationMs,
}: PreviewMatrixProps) {
  const [zoomedAdapter, setZoomedAdapter] = useState<string | null>(null);
  const fixture = STRESS_TEST_FIXTURES[fixtureId];

  const previewMap = new Map(previews.map((p) => [p.adapterId, p]));

  return (
    <section
      aria-label="Synchronized 6-platform preview matrix"
      className="flex min-h-0 flex-col overflow-hidden rounded-md border border-white/8 bg-[#0F1115]"
    >
      {/* Stress-Test Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-zinc-950/60 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sponsor stress-test mode"
            value={sponsorMode}
            onChange={(e) => onSponsorModeChange(e.target.value as PreviewSponsorMode)}
            className="h-8 rounded-sm border border-white/10 bg-[#0F1115] px-2 text-xs text-zinc-100"
          >
            <option value="sponsor_on">Sponsor ON (Dark/Light Auto)</option>
            <option value="carousel_outro">Carousel PR Outro</option>
            <option value="tragedy_off">Tragedy Mode (Ad Stripped)</option>
          </select>

          <select
            aria-label="Typography stress-test fixture"
            value={fixtureId}
            onChange={(e) => onFixtureChange(e.target.value as StressTestFixtureId)}
            className="h-8 rounded-sm border border-white/10 bg-[#0F1115] px-2 text-xs text-zinc-100"
          >
            {Object.values(STRESS_TEST_FIXTURES).map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <Button
            size="sm"
            variant={safeZones ? "default" : "secondary"}
            onClick={onToggleSafeZones}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Safe Zones {safeZones ? "ON" : "OFF"}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {loading ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
              <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
              Rendering...
            </span>
          ) : null}
          <Badge variant={renderMode === "docker-harfbuzz" ? "emerald" : "neutral"}>
            {renderMode === "docker-harfbuzz"
              ? `HarfBuzz ${durationMs ?? 0}ms`
              : "Live Token Wireframe"}
          </Badge>
        </div>
      </div>

      {/* 6-Platform Grid */}
      <div className="grid flex-1 gap-3 overflow-y-auto p-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {PREVIEW_SIX_ADAPTERS.map((adapterId) => {
          const item = previewMap.get(adapterId);
          const isLight = adapterId === "li_editorial_paper_4_5_v2";
          const isStory = adapterId === "story_vertical_9_16_v2";
          const isX = adapterId === "x_split_pane_16_9_v2";
          const adActive = sponsorMode !== "tragedy_off";

          return (
            <div
              key={adapterId}
              className="flex flex-col overflow-hidden rounded-md border border-white/10 bg-zinc-950"
            >
              <div className="flex items-center justify-between border-b border-white/8 px-2.5 py-1.5">
                <span className="font-mono text-[10px] font-medium text-zinc-300">
                  {ADAPTER_LABELS[adapterId] ?? adapterId}
                </span>
                <button
                  type="button"
                  aria-label={`Zoom ${ADAPTER_LABELS[adapterId] ?? adapterId}`}
                  onClick={() => setZoomedAdapter(adapterId)}
                  className="text-zinc-400 hover:text-zinc-100"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="relative flex aspect-[4/5] flex-1 items-center justify-center overflow-hidden p-2">
                {item ? (
                  <img
                    src={item.dataUrl}
                    alt={`${ADAPTER_LABELS[adapterId] ?? adapterId} preview`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div
                    style={{
                      backgroundColor: isLight ? "#F7F6F2" : tokens.surfaces.card_surface,
                      color: isLight ? "#111318" : tokens.ink.primary,
                      borderRadius: `${Math.min(tokens.geometry.border_radius_px, 12)}px`,
                    }}
                    className="flex h-full w-full flex-col justify-between border border-white/10 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        style={{
                          backgroundColor: tokens.brand_accent.primary,
                          color: "#09090B",
                        }}
                        className="rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase"
                      >
                        {fixture.editorialPayload.kicker}
                      </span>
                      <span className="font-mono text-[9px] opacity-70 tabular-nums">
                        v{tokens.token_version}
                      </span>
                    </div>

                    <div className={cn("my-auto space-y-1.5", isX ? "max-w-[62%]" : "")}>
                      <p className="line-clamp-3 text-xs font-semibold leading-snug">
                        {fixture.editorialPayload.headline}
                      </p>
                      <p
                        style={{ color: tokens.brand_accent.primary }}
                        className="font-mono text-[10px] font-semibold tabular-nums"
                      >
                        {fixture.editorialPayload.highlight_token}
                      </p>
                    </div>

                    {adActive ? (
                      <div
                        style={{
                          borderTopColor: isLight ? "rgba(0,0,0,0.12)" : tokens.surfaces.hairline,
                        }}
                        className="flex items-center justify-between border-t pt-1.5 font-mono text-[9px]"
                      >
                        <span className="opacity-70">{isLight ? "POWERED BY" : "পরিবেশনায়"}</span>
                        <span className="font-semibold text-[#E2136E]">
                          {isLight ? "bKash [light SVG]" : "bKash [dark SVG]"}
                        </span>
                      </div>
                    ) : (
                      <p className="font-mono text-[9px] opacity-60">
                        {fixture.editorialPayload.source_credit}
                      </p>
                    )}
                  </div>
                )}

                {safeZones ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex flex-col justify-between"
                  >
                    <div
                      className={cn(
                        "w-full border-b border-red-400/80 bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] text-red-100",
                        isStory ? "h-[13%]" : "h-5",
                      )}
                    >
                      {isStory ? "TOP 250px" : "SAFE TOP"}
                    </div>
                    {isX ? (
                      <div className="absolute inset-y-0 right-0 w-[40%] border-l border-red-400/80 bg-red-500/15 p-1 font-mono text-[9px] text-red-100">
                        40% PHOTO
                      </div>
                    ) : null}
                    <div
                      className={cn(
                        "w-full border-t border-red-400/80 bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] text-red-100",
                        isStory ? "h-[18%]" : adapterId.startsWith("ig_") ? "h-[9%]" : "h-5",
                      )}
                    >
                      {isStory ? "BOT 340px" : adapterId.startsWith("ig_") ? "IG 90px" : "SAFE BOT"}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {zoomedAdapter ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed platform preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setZoomedAdapter(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-lg border border-white/15 bg-[#0F1115]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5">
              <span className="font-mono text-xs text-zinc-200">
                {ADAPTER_LABELS[zoomedAdapter] ?? zoomedAdapter}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setZoomedAdapter(null)}>
                Close
              </Button>
            </div>
            <div className="flex items-center justify-center bg-zinc-950 p-6">
              {previewMap.get(zoomedAdapter) ? (
                <img
                  src={previewMap.get(zoomedAdapter)?.dataUrl}
                  alt={zoomedAdapter}
                  className="max-h-[75vh] w-auto object-contain"
                />
              ) : (
                <p className="text-xs text-zinc-400">
                  Start Docker render-service with RENDER_SERVICE_URL for high-res HarfBuzz zoom.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
