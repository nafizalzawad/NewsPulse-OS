"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export interface KillSwitchModalProps {
  targetLabel: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function KillSwitchModal({ targetLabel, busy, onCancel, onConfirm }: KillSwitchModalProps) {
  const [confirmText, setConfirmText] = useState("");
  if (!targetLabel) return null;

  const ready = confirmText.trim().toUpperCase() === "PAUSE";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm Emergency Sponsor Kill Switch"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md space-y-4 rounded-lg border border-red-500/40 bg-[#0F1115] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">EMERGENCY PAUSE & STRIP PENDING</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Target: <strong className="text-zinc-200">{targetLabel}</strong>. This immediately
              pauses matching flights and dispatches a Priority-1{" "}
              <span className="font-mono text-red-300">ad-hot-rerender</span> job to strip pending
              drafts in &lt; 5s.
            </p>
          </div>
        </div>

        <label className="block space-y-1 text-xs text-zinc-300">
          <span>
            Type <strong className="font-mono text-red-300">PAUSE</strong> to confirm
          </span>
          <input
            autoFocus
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="PAUSE"
            className="h-9 w-full rounded-sm border border-red-500/35 bg-zinc-950 px-3 font-mono text-sm text-zinc-100"
          />
        </label>

        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={!ready || busy}
            onClick={() => {
              setConfirmText("");
              onConfirm();
            }}
          >
            {busy ? "Pausing..." : "Confirm Emergency Pause"}
          </Button>
        </div>
      </div>
    </div>
  );
}
