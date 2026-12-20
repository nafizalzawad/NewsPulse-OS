"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function ShortcutCheatSheetModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  const shortcuts = [
    { key: "J", desc: "Select next post in active queue" },
    { key: "K", desc: "Select previous post in active queue" },
    { key: "A", desc: "Approve & enqueue publish (5s undo toast)" },
    { key: "R", desc: "Open reject-with-reason dialog" },
    { key: "S", desc: "Strip PR sponsor & re-render ad-free cards" },
    { key: "Ctrl + K", desc: "Open global Command Palette" },
    { key: "?", desc: "Toggle this keyboard cheat-sheet" },
    { key: "ESC", desc: "Close open dialog" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Newsroom keyboard shortcuts"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-white/15 bg-[#0F1115] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/8 pb-3">
          <h2 className="text-sm font-semibold text-zinc-100">Keyboard Shortcuts</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
        <ul className="space-y-2 text-xs">
          {shortcuts.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-4">
              <span className="text-zinc-300">{s.desc}</span>
              <kbd className="rounded-sm border border-white/10 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {s.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function RejectPostModal({
  open,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");

  if (!open) return null;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!reason.trim()) return;
    void onConfirm(reason.trim()).then(() => setReason(""));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Reject draft with reason"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4 rounded-lg border border-white/15 bg-[#0F1115] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold text-zinc-100">Reject Draft</h2>
        <label className="block space-y-1.5 text-xs text-zinc-300">
          <span>Reason (logged in audit trail)</span>
          <textarea
            rows={3}
            required
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Unverified secondary claim — wait for official BB circular."
            className="w-full rounded-md border border-white/10 bg-zinc-950 p-2.5 text-sm text-zinc-100"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" variant="danger" disabled={busy}>
            Confirm Reject
          </Button>
        </div>
      </form>
    </div>
  );
}
