"use client";

import { assertTokenAccessibility } from "@newspulse/design-tokens";
import type { BrandDesignTokens } from "@newspulse/shared-contracts";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { publishTokenVersionAction, rollbackTokenVersionAction } from "@/app/actions/design-tokens";
import { PreviewMatrix, type PreviewImageItem } from "@/components/design-studio/preview-matrix";
import { TokenEditorSidebar } from "@/components/design-studio/token-editor-sidebar";
import { VersionHistoryDrawer } from "@/components/design-studio/version-history-drawer";
import type { PreviewSponsorMode, StressTestFixtureId } from "@/lib/design-studio/fixtures";
import type { TokenVersionRow } from "@/lib/design-studio/versioning";

export interface DesignStudioWorkspaceProps {
  brandId: string;
  initialTokens: BrandDesignTokens;
  initialVersions: TokenVersionRow[];
}

export function DesignStudioWorkspace({
  brandId,
  initialTokens,
  initialVersions,
}: DesignStudioWorkspaceProps) {
  const router = useRouter();
  const [tokens, setTokens] = useState<BrandDesignTokens>(initialTokens);
  const [versions, setVersions] = useState<TokenVersionRow[]>(initialVersions);
  const [fixtureId, setFixtureId] = useState<StressTestFixtureId>("normal_bn_economy");
  const [sponsorMode, setSponsorMode] = useState<PreviewSponsorMode>("sponsor_on");
  const [safeZones, setSafeZones] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [previews, setPreviews] = useState<PreviewImageItem[]>([]);
  const [renderMode, setRenderMode] = useState<"docker-harfbuzz" | "simulated" | "idle">("idle");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  useEffect(() => {
    setVersions(initialVersions);
  }, [initialVersions]);

  // Live real-time WCAG AA/AAA contrast check on every keystroke.
  const wcag = useMemo(() => {
    try {
      return assertTokenAccessibility(tokens);
    } catch {
      return {
        ok: false,
        violations: [
          {
            pair: "color.syntax",
            foreground: "invalid",
            background: "invalid",
            actualRatio: 0,
            requiredRatio: 4.5,
          },
        ],
      };
    }
  }, [tokens]);

  // Debounced 450ms call to POST /api/render/preview -> Docker render-service /v2/preview.
  useEffect(() => {
    if (!wcag.ok) return undefined;
    const timer = window.setTimeout(async () => {
      setLoadingPreview(true);
      try {
        const res = await fetch("/api/render/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tokens, fixtureId, sponsorMode }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          mode?: "docker-harfbuzz" | "simulated";
          previews?: PreviewImageItem[];
          totalDurationMs?: number;
        };
        setRenderMode(data.mode ?? "simulated");
        setPreviews(data.previews ?? []);
        setDurationMs(data.totalDurationMs ?? null);
      } catch {
        setRenderMode("simulated");
      } finally {
        setLoadingPreview(false);
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [fixtureId, sponsorMode, tokens, wcag.ok]);

  const handlePublish = async (bumpLevel: "patch" | "minor") => {
    if (!wcag.ok || busy) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await publishTokenVersionAction({ brandId, tokens, bumpLevel });
      const nextTokens = { ...tokens, token_version: res.tokenVersion };
      setTokens(nextTokens);
      setStatusBanner(`Published immutable token version v${res.tokenVersion}.`);
      router.refresh();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to publish tokens.");
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (tokenRowId: string) => {
    if (busy) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await rollbackTokenVersionAction({ brandId, tokenRowId });
      const target = versions.find((v) => v.id === tokenRowId);
      if (target) setTokens(target.tokens);
      setHistoryOpen(false);
      setStatusBanner(`Rolled back active design DNA to v${res.tokenVersion}.`);
      router.refresh();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Rollback failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Design DNA Studio
          </p>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            6-Platform Preview Matrix & Token Versioning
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

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[330px_minmax(0,1fr)]">
        <TokenEditorSidebar
          tokens={tokens}
          wcag={wcag}
          busy={busy}
          onChange={setTokens}
          onPublish={(lvl) => void handlePublish(lvl)}
          onOpenHistory={() => setHistoryOpen(true)}
        />

        <PreviewMatrix
          tokens={tokens}
          fixtureId={fixtureId}
          onFixtureChange={setFixtureId}
          sponsorMode={sponsorMode}
          onSponsorModeChange={setSponsorMode}
          safeZones={safeZones}
          onToggleSafeZones={() => setSafeZones((p) => !p)}
          previews={previews}
          renderMode={renderMode}
          loading={loadingPreview}
          durationMs={durationMs}
        />
      </div>

      <VersionHistoryDrawer
        open={historyOpen}
        versions={versions}
        busy={busy}
        onClose={() => setHistoryOpen(false)}
        onRollback={(id) => void handleRollback(id)}
      />
    </div>
  );
}
