"use client";

import { Keyboard, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { approvePostAction, rejectPostAction, undoApprovePostAction } from "@/app/actions/newsroom";
import { FactAuditPanel } from "@/components/newsroom/fact-audit-panel";
import { RejectPostModal, ShortcutCheatSheetModal } from "@/components/newsroom/newsroom-modals";
import { QueuePane } from "@/components/newsroom/queue-pane";
import { VisualInspector } from "@/components/newsroom/visual-inspector";
import { Button } from "@/components/ui/button";
import { classifyPostTab } from "@/lib/newsroom/numeric-diff";
import type { ApprovalStatus, NewsroomPostItem, NewsroomTab } from "@/lib/newsroom/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface NewsroomWorkspaceProps {
  orgId: string;
  initialPosts: NewsroomPostItem[];
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function NewsroomWorkspace({ orgId, initialPosts }: NewsroomWorkspaceProps) {
  const router = useRouter();
  const [posts, setPosts] = useState<NewsroomPostItem[]>(initialPosts);
  const [activeTab, setActiveTab] = useState<NewsroomTab>("pending");
  const [selectedId, setSelectedId] = useState<string | null>(
    () =>
      initialPosts.find((p) => classifyPostTab(p.approvalStatus) === "pending")?.id ??
      initialPosts[0]?.id ??
      null,
  );
  const [busy, setBusy] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{
    postId: string;
    previousStatus: ApprovalStatus;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPosts(initialPosts);
  }, [initialPosts]);

  // Supabase Realtime subscription on `generated_posts` filtered by `org_id`.
  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(`newsroom-posts-${orgId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "generated_posts",
            filter: `org_id=eq.${orgId}`,
          },
          () => {
            router.refresh();
          },
        )
        .subscribe();

      return () => {
        if (channel) {
          void supabase.removeChannel(channel);
        }
      };
    } catch {
      return undefined;
    }
  }, [orgId, router]);

  const visiblePosts = useMemo(
    () => posts.filter((p) => classifyPostTab(p.approvalStatus) === activeTab),
    [activeTab, posts],
  );

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedId) ?? visiblePosts[0] ?? null,
    [posts, selectedId, visiblePosts],
  );

  const triggerUndoToast = useCallback((postId: string, previousStatus: ApprovalStatus) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast({ postId, previousStatus });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
    }, 5000);
  }, []);

  const handleApprove = useCallback(async () => {
    if (!selectedPost || busy) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const res = await approvePostAction(selectedPost.id);
      setPosts((prev) =>
        prev.map((p) => (p.id === selectedPost.id ? { ...p, approvalStatus: "APPROVED" } : p)),
      );
      triggerUndoToast(selectedPost.id, res.previousStatus);
      setStatusBanner("Approved & queued for publishing.");
      router.refresh();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to approve post.");
    } finally {
      setBusy(false);
    }
  }, [busy, router, selectedPost, triggerUndoToast]);

  const handleUndoApprove = useCallback(async () => {
    if (!undoToast || busy) return;
    setBusy(true);
    try {
      await undoApprovePostAction(undoToast.postId, undoToast.previousStatus);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === undoToast.postId ? { ...p, approvalStatus: undoToast.previousStatus } : p,
        ),
      );
      setUndoToast(null);
      setStatusBanner("Approval reverted.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [busy, router, undoToast]);

  const handleRejectConfirm = useCallback(
    async (reason: string) => {
      if (!selectedPost || busy) return;
      setBusy(true);
      try {
        await rejectPostAction(selectedPost.id, reason);
        setPosts((prev) =>
          prev.map((p) => (p.id === selectedPost.id ? { ...p, approvalStatus: "REJECTED" } : p)),
        );
        setRejectOpen(false);
        setStatusBanner("Draft rejected and logged.");
        router.refresh();
      } catch (err) {
        setStatusBanner(err instanceof Error ? err.message : "Failed to reject post.");
      } finally {
        setBusy(false);
      }
    },
    [busy, router, selectedPost],
  );

  const handleRerender = useCallback(
    async (opts: {
      forceStripAd?: boolean;
      patch?: {
        kicker: string;
        headline: string;
        highlight_token: string;
        caption_text: string;
      };
    }) => {
      if (!selectedPost || busy) return;
      setBusy(true);
      setStatusBanner(null);
      try {
        const res = await fetch(`/api/posts/${selectedPost.id}/rerender`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(opts),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          message?: string;
          strippedAd?: boolean;
        };
        if (!res.ok) {
          setStatusBanner(data.message ?? data.error ?? "Re-render failed.");
          return;
        }
        if (opts.forceStripAd) {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === selectedPost.id
                ? {
                    ...p,
                    sponsorSafe: false,
                    renderedPlatforms: p.renderedPlatforms.map((rp) => ({
                      ...rp,
                      adActive: false,
                      adFlightId: null,
                    })),
                  }
                : p,
            ),
          );
          setStatusBanner("Ad stripped and tragedy lock enforced.");
        } else {
          setStatusBanner(data.message ?? "Quick edit saved and re-rendered.");
        }
        router.refresh();
      } catch (err) {
        setStatusBanner(err instanceof Error ? err.message : "Network error during re-render.");
      } finally {
        setBusy(false);
      }
    },
    [busy, router, selectedPost],
  );

  // Single-key newsroom shortcuts suspended inside inputs / textareas / selects / contenteditable.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShortcutOpen(false);
        setRejectOpen(false);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableElement(e.target)) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "?") {
        e.preventDefault();
        setShortcutOpen((prev) => !prev);
        return;
      }
      if (shortcutOpen || rejectOpen) return;

      if (key === "j" || key === "k") {
        e.preventDefault();
        if (visiblePosts.length === 0) return;
        const idx = visiblePosts.findIndex((p) => p.id === selectedPost?.id);
        const nextIdx =
          key === "j"
            ? (idx + 1) % visiblePosts.length
            : (idx - 1 + visiblePosts.length) % visiblePosts.length;
        const nextPost = visiblePosts[nextIdx];
        if (nextPost) setSelectedId(nextPost.id);
        return;
      }
      if (key === "a") {
        e.preventDefault();
        void handleApprove();
        return;
      }
      if (key === "r") {
        e.preventDefault();
        if (selectedPost) setRejectOpen(true);
        return;
      }
      if (key === "s") {
        e.preventDefault();
        void handleRerender({ forceStripAd: true });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleApprove, handleRerender, rejectOpen, selectedPost, shortcutOpen, visiblePosts]);

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Newsroom Hub
          </p>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Live Approval Queue & Fact-Audit Desk
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {statusBanner ? (
            <span
              role="status"
              aria-live="polite"
              className="rounded-sm border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300"
            >
              {statusBanner}
            </span>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => setShortcutOpen(true)}>
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            Shortcuts <kbd className="ml-1 font-mono text-[10px] opacity-70">?</kbd>
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[310px_minmax(0,1fr)_310px]">
        <QueuePane
          posts={posts}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          selectedId={selectedPost?.id ?? null}
          onSelect={setSelectedId}
        />

        <VisualInspector
          post={selectedPost}
          busy={busy}
          onApprove={() => void handleApprove()}
          onReject={() => setRejectOpen(true)}
          onStripAd={() => void handleRerender({ forceStripAd: true })}
          onQuickEditRerender={(patch) => handleRerender({ patch })}
        />

        <FactAuditPanel post={selectedPost} />
      </div>

      {undoToast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-md border border-emerald-500/40 bg-[#0F1115] px-4 py-2.5 text-xs text-zinc-100 shadow-lg"
        >
          <span>Post approved & queued.</span>
          <Button size="sm" variant="secondary" onClick={() => void handleUndoApprove()}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Undo (5s)
          </Button>
        </div>
      ) : null}

      <ShortcutCheatSheetModal open={shortcutOpen} onClose={() => setShortcutOpen(false)} />
      <RejectPostModal
        open={rejectOpen}
        busy={busy}
        onClose={() => setRejectOpen(false)}
        onConfirm={handleRejectConfirm}
      />
    </div>
  );
}
