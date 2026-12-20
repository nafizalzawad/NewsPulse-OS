"use client";

import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";
import { useState, type DragEvent } from "react";
import { Badge } from "@/components/ui/badge";
import type { SvgValidationResult } from "@/lib/ad-ops/svg-validator";
import type { CreativeKitRow } from "@/lib/ad-ops/types";

export function CreativeKitsTab({ creativeKits }: { creativeKits: readonly CreativeKitRow[] }) {
  const [selectedVariant, setSelectedVariant] = useState<
    "logo_on_dark_svg" | "logo_on_light_svg" | "logo_mono_svg"
  >("logo_on_dark_svg");
  const [validation, setValidation] = useState<SvgValidationResult | null>(null);
  const [checking, setChecking] = useState(false);

  const inspectSvgText = async (svgContent: string) => {
    setChecking(true);
    try {
      const res = await fetch("/api/ad-ops/svg-validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ svgContent }),
      });
      const data = (await res.json()) as SvgValidationResult;
      setValidation(data);
    } finally {
      setChecking(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    void file.text().then((text) => inspectSvgText(text));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="overflow-hidden rounded-md border border-white/8 bg-[#0F1115]">
        <div className="border-b border-white/8 px-4 py-3 text-xs font-medium text-zinc-300">
          Creative Kits ({creativeKits.length})
        </div>
        {creativeKits.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-400">
            No SVG creative kits uploaded yet.
          </div>
        ) : (
          <ul className="divide-y divide-white/8">
            {creativeKits.map((kit) => (
              <li
                key={kit.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    {kit.kitName}{" "}
                    <span className="font-mono text-xs text-zinc-400">v{kit.version}</span>
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                    {kit.lockupLabelEn} / {kit.lockupLabelBn} · Accent {kit.brandAccentHex}
                  </p>
                </div>
                <Badge variant={kit.wcagVerified ? "emerald" : "amber"}>
                  {kit.wcagVerified ? "WCAG VERIFIED" : "NEEDS QA"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-md border border-white/8 bg-[#0F1115] p-4">
        <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
          SVG Security & WCAG Validator
        </p>

        <div className="flex gap-1.5">
          {(["logo_on_dark_svg", "logo_on_light_svg", "logo_mono_svg"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setSelectedVariant(v)}
              className={
                selectedVariant === v
                  ? "rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] text-emerald-300"
                  : "rounded-sm border border-white/10 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-400"
              }
            >
              {v.replace("logo_", "").replace("_svg", "")}
            </button>
          ))}
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-white/15 bg-zinc-950 px-4 py-8 text-center"
        >
          <Upload className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <p className="text-xs text-zinc-300">
            Drop an <span className="font-mono text-zinc-100">.svg</span> file to sanitize & verify
          </p>
          <label className="cursor-pointer rounded-sm border border-white/15 bg-zinc-900 px-3 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800">
            Choose File
            <input
              type="file"
              accept=".svg,image/svg+xml"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void f.text().then((t) => inspectSvgText(t));
              }}
            />
          </label>
          {checking ? (
            <span className="font-mono text-[10px] text-zinc-400">Scanning...</span>
          ) : null}
        </div>

        {validation ? (
          <div
            role="status"
            aria-live="polite"
            className={
              validation.ok
                ? "space-y-2 rounded-sm border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200"
                : "space-y-2 rounded-sm border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200"
            }
          >
            <div className="flex items-center gap-1.5 font-medium">
              {validation.ok ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>SVG Safe & WCAG AA Verified</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-red-400" aria-hidden="true" />
                  <span>{validation.rejectedSecurity ? "SECURITY REJECTED" : "QA FAILED"}</span>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1 font-mono text-[10px] tabular-nums">
              <span>viewBox: {validation.viewBox ?? "—"}</span>
              <span>ratio: {validation.aspectRatio ?? "—"}</span>
              <span>dark: {validation.darkSurfaceContrast ?? "—"}:1</span>
              <span>light: {validation.lightSurfaceContrast ?? "—"}:1</span>
            </div>

            {validation.errors.length > 0 ? (
              <ul className="space-y-1 text-[11px] text-red-200">
                {validation.errors.map((err) => (
                  <li key={err}>• {err}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
