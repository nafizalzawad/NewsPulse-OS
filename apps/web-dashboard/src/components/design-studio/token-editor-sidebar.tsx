"use client";

import type { AccessibilityReport } from "@newspulse/design-tokens";
import type { BrandDesignTokens } from "@newspulse/shared-contracts";
import { AlertTriangle, CheckCircle2, History, UploadCloud } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface TokenEditorSidebarProps {
  tokens: BrandDesignTokens;
  wcag: AccessibilityReport;
  busy: boolean;
  onChange: (next: BrandDesignTokens) => void;
  onPublish: (bumpLevel: "patch" | "minor") => void;
  onOpenHistory: () => void;
}

function ColorInputRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const isHex = /^#[0-9A-Fa-f]{6}$/.test(value);
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
      <span className="truncate">{label}</span>
      <span className="flex items-center gap-1.5">
        {isHex ? (
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            aria-label={`${label} color picker`}
            className="h-6 w-6 cursor-pointer rounded-sm border border-white/10 bg-transparent p-0"
          />
        ) : null}
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} color value`}
          className="h-7 w-28 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-[11px] text-zinc-100 tabular-nums"
        />
      </span>
    </label>
  );
}

export function TokenEditorSidebar({
  tokens,
  wcag,
  busy,
  onChange,
  onPublish,
  onOpenHistory,
}: TokenEditorSidebarProps) {
  return (
    <aside
      aria-label="Brand design token editor"
      className="flex min-h-0 flex-col overflow-hidden rounded-md border border-white/8 bg-[#0F1115]"
    >
      <div className="flex items-center justify-between border-b border-white/8 px-3.5 py-2.5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
            Token Inspector
          </p>
          <p className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
            {tokens.brand_slug} · v{tokens.token_version}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpenHistory}>
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          History
        </Button>
      </div>

      {/* Live WCAG Contrast Meter */}
      <div
        role="status"
        aria-live="polite"
        className={
          wcag.ok
            ? "flex items-center justify-between border-b border-white/8 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300"
            : "space-y-1 border-b border-red-500/30 bg-red-500/15 px-3.5 py-2 text-xs text-red-200"
        }
      >
        <div className="flex items-center gap-1.5 font-medium">
          {wcag.ok ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>WCAG AA/AAA Passed</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
              <span>{wcag.violations.length} Contrast Violation(s) — Publish Locked</span>
            </>
          )}
        </div>
        {!wcag.ok ? (
          <ul className="space-y-0.5 font-mono text-[10px] text-red-200/90 tabular-nums">
            {wcag.violations.slice(0, 3).map((v) => (
              <li key={v.pair}>
                {v.pair}: {v.actualRatio.toFixed(2)}:1 &lt; {v.requiredRatio}:1
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-3.5">
        {/* Surfaces */}
        <div className="space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Surfaces</p>
          <ColorInputRow
            label="Canvas BG"
            value={tokens.surfaces.canvas_bg}
            onChange={(val) =>
              onChange({ ...tokens, surfaces: { ...tokens.surfaces, canvas_bg: val } })
            }
          />
          <ColorInputRow
            label="Card Surface"
            value={tokens.surfaces.card_surface}
            onChange={(val) =>
              onChange({ ...tokens, surfaces: { ...tokens.surfaces, card_surface: val } })
            }
          />
          <ColorInputRow
            label="Elevated Surface"
            value={tokens.surfaces.elevated_surface}
            onChange={(val) =>
              onChange({ ...tokens, surfaces: { ...tokens.surfaces, elevated_surface: val } })
            }
          />
          <ColorInputRow
            label="Hairline"
            value={tokens.surfaces.hairline}
            onChange={(val) =>
              onChange({ ...tokens, surfaces: { ...tokens.surfaces, hairline: val } })
            }
          />
        </div>

        {/* Ink Hierarchy */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            Ink Hierarchy
          </p>
          <ColorInputRow
            label="Primary Ink"
            value={tokens.ink.primary}
            onChange={(val) => onChange({ ...tokens, ink: { ...tokens.ink, primary: val } })}
          />
          <ColorInputRow
            label="Secondary Ink"
            value={tokens.ink.secondary}
            onChange={(val) => onChange({ ...tokens, ink: { ...tokens.ink, secondary: val } })}
          />
          <ColorInputRow
            label="Muted Ink"
            value={tokens.ink.muted}
            onChange={(val) => onChange({ ...tokens, ink: { ...tokens.ink, muted: val } })}
          />
          <ColorInputRow
            label="Inverse Ink"
            value={tokens.ink.inverse}
            onChange={(val) => onChange({ ...tokens, ink: { ...tokens.ink, inverse: val } })}
          />
        </div>

        {/* Brand Accents */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            Brand Accents
          </p>
          <ColorInputRow
            label="Primary Accent"
            value={tokens.brand_accent.primary}
            onChange={(val) =>
              onChange({ ...tokens, brand_accent: { ...tokens.brand_accent, primary: val } })
            }
          />
          <ColorInputRow
            label="Secondary Accent"
            value={tokens.brand_accent.secondary}
            onChange={(val) =>
              onChange({ ...tokens, brand_accent: { ...tokens.brand_accent, secondary: val } })
            }
          />
          <ColorInputRow
            label="Breaking Alert"
            value={tokens.brand_accent.breaking}
            onChange={(val) =>
              onChange({ ...tokens, brand_accent: { ...tokens.brand_accent, breaking: val } })
            }
          />
        </div>

        {/* Typography */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              Typography Pairings
            </p>
            <Badge variant="neutral">letter-spacing: 0px</Badge>
          </div>
          <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
            <span>Bangla Display</span>
            <select
              value={tokens.typography.bangla_display_family}
              onChange={(e) =>
                onChange({
                  ...tokens,
                  typography: {
                    ...tokens.typography,
                    bangla_display_family: e.target
                      .value as BrandDesignTokens["typography"]["bangla_display_family"],
                  },
                })
              }
              className="h-7 rounded-sm border border-white/10 bg-zinc-950 px-2 text-[11px] text-zinc-100"
            >
              <option value="Hind Siliguri">Hind Siliguri</option>
              <option value="Noto Sans Bengali">Noto Sans Bengali</option>
              <option value="Anek Bangla">Anek Bangla</option>
              <option value="Li Ador Noirrit">Li Ador Noirrit</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
            <span>Latin Display</span>
            <select
              value={tokens.typography.latin_display_family}
              onChange={(e) =>
                onChange({
                  ...tokens,
                  typography: {
                    ...tokens.typography,
                    latin_display_family: e.target
                      .value as BrandDesignTokens["typography"]["latin_display_family"],
                  },
                })
              }
              className="h-7 rounded-sm border border-white/10 bg-zinc-950 px-2 text-[11px] text-zinc-100"
            >
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              <option value="Newsreader">Newsreader</option>
              <option value="Space Grotesk">Space Grotesk</option>
            </select>
          </label>
        </div>

        {/* Geometry */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Geometry</p>
          <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
            <span>Outer Padding (px)</span>
            <input
              type="number"
              min={24}
              max={120}
              value={tokens.geometry.outer_padding_px}
              onChange={(e) =>
                onChange({
                  ...tokens,
                  geometry: { ...tokens.geometry, outer_padding_px: Number(e.target.value) },
                })
              }
              className="h-7 w-20 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-[11px] text-zinc-100 tabular-nums"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
            <span>Border Radius (px)</span>
            <input
              type="number"
              min={0}
              max={32}
              value={tokens.geometry.border_radius_px}
              onChange={(e) =>
                onChange({
                  ...tokens,
                  geometry: { ...tokens.geometry, border_radius_px: Number(e.target.value) },
                })
              }
              className="h-7 w-20 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-[11px] text-zinc-100 tabular-nums"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-zinc-300">
            <span>Grain Opacity</span>
            <input
              type="number"
              step={0.005}
              min={0.02}
              max={0.03}
              value={tokens.geometry.grain_opacity}
              onChange={(e) =>
                onChange({
                  ...tokens,
                  geometry: { ...tokens.geometry, grain_opacity: Number(e.target.value) },
                })
              }
              className="h-7 w-20 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-[11px] text-zinc-100 tabular-nums"
            />
          </label>
        </div>

        {/* Platform Surface Map summary */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            Platform Surface Map
          </p>
          <div className="space-y-1 font-mono text-[10px] text-zinc-400 tabular-nums">
            <p>
              IG 4:5: {tokens.platform_surface_map.ig_magazine_4_5_v2.width_px}×
              {tokens.platform_surface_map.ig_magazine_4_5_v2.height_px} (bottom safe{" "}
              {tokens.platform_surface_map.ig_magazine_4_5_v2.safe_bottom_px}px)
            </p>
            <p>
              Story 9:16: top {tokens.platform_surface_map.story_vertical_9_16_v2.safe_top_px}px /
              bot {tokens.platform_surface_map.story_vertical_9_16_v2.safe_bottom_px}px
            </p>
            <p>
              Telegram: min {tokens.platform_surface_map.telegram_card_16_9_v2.min_contrast_ratio}:1
              AAA
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-white/8 bg-zinc-950/60 p-3">
        <Button
          size="sm"
          disabled={!wcag.ok || busy}
          onClick={() => onPublish("patch")}
          className="flex-1"
        >
          <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
          Publish Patch
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!wcag.ok || busy}
          onClick={() => onPublish("minor")}
        >
          Minor
        </Button>
      </div>
    </aside>
  );
}
