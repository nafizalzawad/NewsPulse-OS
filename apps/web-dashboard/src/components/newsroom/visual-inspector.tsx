"use client";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  PencilLine,
  RefreshCw,
  ShieldOff,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { NewsroomPostItem } from "@/lib/newsroom/types";
import { cn } from "@/lib/utils";

const PLATFORM_LABELS: Record<string, string> = {
  ig_magazine_4_5_v2: "IG 4:5",
  ig_carousel_4_5_v2: "IG Carousel",
  fb_feed_4_5_v2: "FB 4:5",
  fb_breaking_1_1_v2: "FB 1:1",
  li_editorial_paper_4_5_v2: "LinkedIn",
  x_split_pane_16_9_v2: "X 16:9",
  story_vertical_9_16_v2: "Story 9:16",
  telegram_card_16_9_v2: "Telegram",
};

export interface VisualInspectorProps {
  post: NewsroomPostItem | null;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onStripAd: () => void;
  onQuickEditRerender: (patch: {
    kicker: string;
    headline: string;
    highlight_token: string;
    caption_text: string;
  }) => Promise<void>;
}

export function VisualInspector({
  post,
  busy,
  onApprove,
  onReject,
  onStripAd,
  onQuickEditRerender,
}: VisualInspectorProps) {
  const [selectedAdapter, setSelectedAdapter] = useState<string>("ig_magazine_4_5_v2");
  const [slideIndex, setSlideIndex] = useState(0);
  const [safeZoneOn, setSafeZoneOn] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [kicker, setKicker] = useState("");
  const [headline, setHeadline] = useState("");
  const [highlightToken, setHighlightToken] = useState("");
  const [captionText, setCaptionText] = useState("");

  useEffect(() => {
    if (!post) return;
    setSelectedAdapter(post.renderedPlatforms[0]?.adapterId ?? "ig_magazine_4_5_v2");
    setSlideIndex(0);
    setKicker(post.editorialPayload.kicker);
    setHeadline(post.editorialPayload.headline);
    setHighlightToken(post.editorialPayload.highlight_token);
    setCaptionText(post.editorialPayload.caption_text);
  }, [post]);

  if (!post) {
    return (
      <section className="flex items-center justify-center rounded-md border border-white/8 bg-[#0F1115] p-8 text-sm text-zinc-400">
        Select a post from the queue to inspect rendered previews and editorial copy.
      </section>
    );
  }

  const activeRender =
    post.renderedPlatforms.find((p) => p.adapterId === selectedAdapter) ??
    post.renderedPlatforms[0] ??
    null;

  const slides = activeRender?.slides ?? [];
  const activePreviewUrl =
    slides.length > 0
      ? (slides[slideIndex] ?? activeRender?.publicUrl ?? null)
      : (activeRender?.publicUrl ?? null);

  return (
    <section
      aria-label="Visual card and editorial copy inspector"
      className="flex min-h-0 flex-col overflow-hidden rounded-md border border-white/8 bg-[#0F1115]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(post.renderedPlatforms.length > 0
            ? post.renderedPlatforms.map((r) => r.adapterId)
            : ["ig_magazine_4_5_v2"]
          ).map((adapterId) => (
            <button
              key={adapterId}
              type="button"
              onClick={() => {
                setSelectedAdapter(adapterId);
                setSlideIndex(0);
              }}
              className={cn(
                "rounded-sm border px-2 py-1 font-mono text-[11px] transition-colors",
                selectedAdapter === adapterId
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200",
              )}
            >
              {PLATFORM_LABELS[adapterId] ?? adapterId}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={safeZoneOn ? "default" : "secondary"}
            onClick={() => setSafeZoneOn((prev) => !prev)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Safe Zones
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setEditOpen((prev) => !prev)}>
            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
            Quick Edit
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="relative mx-auto flex min-h-[280px] max-w-md items-center justify-center overflow-hidden rounded-md border border-white/10 bg-zinc-950">
          {activePreviewUrl ? (
            <img
              src={activePreviewUrl}
              alt={post.editorialPayload.headline}
              className="max-h-[420px] w-full object-contain"
            />
          ) : (
            <div className="space-y-2 px-6 py-10 text-center">
              <Badge variant="neutral">{post.editorialPayload.kicker}</Badge>
              <p className="text-lg font-semibold leading-snug text-zinc-100">
                {post.editorialPayload.headline}
              </p>
              <p className="font-mono text-xs text-emerald-400 tabular-nums">
                {post.editorialPayload.highlight_token}
              </p>
              <p className="pt-2 text-[11px] text-zinc-500">
                No rendered R2 asset attached yet — click Quick Edit or Re-render.
              </p>
            </div>
          )}

          {safeZoneOn ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col justify-between"
            >
              <div
                className={cn(
                  "w-full border-b border-red-400/70 bg-red-500/20 px-2 py-1 font-mono text-[10px] text-red-200",
                  selectedAdapter === "story_vertical_9_16_v2" ? "h-[13%]" : "h-6",
                )}
              >
                {selectedAdapter === "story_vertical_9_16_v2"
                  ? "STORY TOP 250px DEAD ZONE"
                  : "TOP MARGIN"}
              </div>
              {selectedAdapter === "x_split_pane_16_9_v2" ? (
                <div className="absolute inset-y-0 right-0 w-[40%] border-l border-red-400/70 bg-red-500/15 p-2 font-mono text-[10px] text-red-200">
                  X 40% IMAGE PANE
                </div>
              ) : null}
              <div
                className={cn(
                  "w-full border-t border-red-400/70 bg-red-500/20 px-2 py-1 font-mono text-[10px] text-red-200",
                  selectedAdapter === "story_vertical_9_16_v2"
                    ? "h-[18%]"
                    : selectedAdapter.startsWith("ig_")
                      ? "h-[8%]"
                      : "h-6",
                )}
              >
                {selectedAdapter === "story_vertical_9_16_v2"
                  ? "STORY BOTTOM 340px DEAD ZONE"
                  : selectedAdapter.startsWith("ig_")
                    ? "IG 90px CHROME"
                    : "BOTTOM SAFE"}
              </div>
            </div>
          ) : null}
        </div>

        {slides.length > 1 ? (
          <div className="mt-2.5 flex items-center justify-center gap-3">
            <Button
              size="icon"
              variant="secondary"
              aria-label="Previous carousel slide"
              disabled={slideIndex === 0}
              onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="font-mono text-xs text-zinc-300 tabular-nums">
              {slideIndex + 1} / {slides.length}
            </span>
            <Button
              size="icon"
              variant="secondary"
              aria-label="Next carousel slide"
              disabled={slideIndex >= slides.length - 1}
              onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {editOpen ? (
          <form
            className="mt-4 space-y-3 rounded-md border border-white/10 bg-zinc-950 p-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void onQuickEditRerender({
                kicker,
                headline,
                highlight_token: highlightToken,
                caption_text: captionText,
              });
            }}
          >
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
                Inline Quick Edit & Re-render
              </p>
              <button
                type="button"
                aria-label="Close quick edit"
                onClick={() => setEditOpen(false)}
                className="text-zinc-400 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-zinc-300">
                <span>Kicker</span>
                <input
                  value={kicker}
                  onChange={(e) => setKicker(e.target.value)}
                  className="h-8 w-full rounded-sm border border-white/10 bg-[#0F1115] px-2 text-xs text-zinc-100"
                />
              </label>
              <label className="space-y-1 text-xs text-zinc-300">
                <span>Highlight Token</span>
                <input
                  value={highlightToken}
                  onChange={(e) => setHighlightToken(e.target.value)}
                  className="h-8 w-full rounded-sm border border-white/10 bg-[#0F1115] px-2 text-xs text-zinc-100 tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs text-zinc-300">
              <span>Headline</span>
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="h-9 w-full rounded-sm border border-white/10 bg-[#0F1115] px-2.5 text-sm text-zinc-100"
              />
            </label>

            <label className="block space-y-1 text-xs text-zinc-300">
              <span>Caption</span>
              <textarea
                rows={3}
                value={captionText}
                onChange={(e) => setCaptionText(e.target.value)}
                className="w-full rounded-sm border border-white/10 bg-[#0F1115] p-2 text-xs text-zinc-100"
              />
            </label>

            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy}>
                <RefreshCw className={cn("h-3.5 w-3.5", busy ? "animate-spin" : "")} />
                Save & Re-render
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-2 rounded-md border border-white/8 bg-zinc-950/60 p-3.5 text-xs leading-relaxed text-zinc-300">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              Caption Preview
            </p>
            <p>{post.editorialPayload.caption_text}</p>
            <p className="font-mono text-[11px] text-zinc-400">
              {post.editorialPayload.source_credit}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-zinc-950/60 px-3.5 py-2.5">
        <Button size="sm" variant="danger" disabled={busy} onClick={onStripAd}>
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          Strip Ad (No-Ad) <kbd className="ml-1 font-mono text-[10px] opacity-80">S</kbd>
        </Button>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={onReject}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Reject <kbd className="ml-1 font-mono text-[10px] opacity-70">R</kbd>
          </Button>
          <Button size="sm" disabled={busy} onClick={onApprove}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Approve & Enqueue <kbd className="ml-1 font-mono text-[10px] opacity-80">A</kbd>
          </Button>
        </div>
      </div>
    </section>
  );
}
