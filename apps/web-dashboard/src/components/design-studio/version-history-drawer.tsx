"use client";

import { RotateCcw, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { computeTokenJsonDiff, type TokenVersionRow } from "@/lib/design-studio/versioning";

export interface VersionHistoryDrawerProps {
  open: boolean;
  versions: readonly TokenVersionRow[];
  busy: boolean;
  onClose: () => void;
  onRollback: (tokenRowId: string) => void;
}

export function VersionHistoryDrawer({
  open,
  versions,
  busy,
  onClose,
  onRollback,
}: VersionHistoryDrawerProps) {
  const [compareLeftId, setCompareLeftId] = useState<string>(
    versions[1]?.id ?? versions[0]?.id ?? "",
  );
  const [compareRightId, setCompareRightId] = useState<string>(versions[0]?.id ?? "");

  const leftRow = versions.find((v) => v.id === compareLeftId) ?? versions[1] ?? versions[0];
  const rightRow = versions.find((v) => v.id === compareRightId) ?? versions[0];

  const diffs = useMemo(() => {
    if (!leftRow || !rightRow) return [];
    return computeTokenJsonDiff(leftRow.tokens, rightRow.tokens);
  }, [leftRow, rightRow]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label="Design token version history"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-white/15 bg-[#0F1115]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              Immutable History
            </p>
            <h2 className="text-sm font-semibold text-zinc-100">Version History & Rollback</h2>
          </div>
          <Button size="icon" variant="ghost" aria-label="Close history drawer" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          <ul className="space-y-2">
            {versions.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-zinc-950 px-3 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                      v{v.tokenVersion}
                    </span>
                    {v.isActive ? <Badge variant="emerald">ACTIVE</Badge> : null}
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
                    {v.createdAt}
                  </p>
                </div>

                {!v.isActive ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onRollback(v.id)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rollback
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>

          {versions.length >= 2 ? (
            <div className="space-y-3 border-t border-white/8 pt-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                JSON Diff Comparator
              </p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Compare base version"
                  value={leftRow?.id ?? ""}
                  onChange={(e) => setCompareLeftId(e.target.value)}
                  className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-xs text-zinc-100"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.tokenVersion}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Compare target version"
                  value={rightRow?.id ?? ""}
                  onChange={(e) => setCompareRightId(e.target.value)}
                  className="h-8 rounded-sm border border-white/10 bg-zinc-950 px-2 font-mono text-xs text-zinc-100"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.tokenVersion}
                    </option>
                  ))}
                </select>
              </div>

              {diffs.length === 0 ? (
                <p className="text-xs text-zinc-400">Versions are identical.</p>
              ) : (
                <div className="overflow-hidden rounded-sm border border-white/10">
                  <table className="w-full text-left font-mono text-[10px] tabular-nums">
                    <thead className="border-b border-white/8 bg-zinc-950 text-zinc-400">
                      <tr>
                        <th className="px-2 py-1.5">Token Path</th>
                        <th className="px-2 py-1.5">Before</th>
                        <th className="px-2 py-1.5">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {diffs.map((d) => (
                        <tr key={d.path}>
                          <td className="px-2 py-1.5 text-zinc-200">{d.path}</td>
                          <td className="px-2 py-1.5 text-red-300">{d.before}</td>
                          <td className="px-2 py-1.5 text-emerald-300">{d.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
