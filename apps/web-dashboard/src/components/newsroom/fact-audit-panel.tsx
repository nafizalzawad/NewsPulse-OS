"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, ExternalLink, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { buildNumericComparisonRows } from "@/lib/newsroom/numeric-diff";
import type { NewsroomPostItem } from "@/lib/newsroom/types";
import { cn } from "@/lib/utils";

export interface FactAuditPanelProps {
  post: NewsroomPostItem | null;
}

export function FactAuditPanel({ post }: FactAuditPanelProps) {
  const [traceOpen, setTraceOpen] = useState(true);

  if (!post) {
    return (
      <section className="rounded-md border border-white/8 bg-[#0F1115] p-6 text-xs text-zinc-400">
        Fact-audit verification details appear here when a draft is selected.
      </section>
    );
  }

  const rows = buildNumericComparisonRows(
    post.factAudit.sourceNumbers,
    post.factAudit.draftNumbers,
  );
  const trace = post.factAudit.adDecisionTrace;

  return (
    <section
      aria-label="Fact-audit verification panel"
      className="flex min-h-0 flex-col overflow-y-auto rounded-md border border-white/8 bg-[#0F1115]"
    >
      <div className="border-b border-white/8 px-3.5 py-3">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
            Fact Audit Desk
          </p>
          <Badge variant={post.factAudit.passed ? "emerald" : "crimson"}>
            {post.factAudit.fidelityScore !== null
              ? `${(post.factAudit.fidelityScore * 100).toFixed(1)}%`
              : post.factAudit.passed
                ? "VERIFIED"
                : "FLAGGED"}
          </Badge>
        </div>
      </div>

      <div className="space-y-4 p-3.5">
        {/* Side-by-Side Numeric Comparison */}
        <div>
          <p className="mb-2 text-xs font-medium text-zinc-300">
            Numeric Grounding (Source vs Draft)
          </p>
          {rows.length === 0 ? (
            <p className="rounded-sm border border-white/8 bg-zinc-950 p-2.5 text-[11px] text-zinc-400">
              No numeric tokens extracted yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-sm border border-white/8">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-white/8 bg-zinc-950 text-[10px] uppercase text-zinc-400">
                  <tr>
                    <th className="px-2.5 py-1.5">Source</th>
                    <th className="px-2.5 py-1.5">Draft</th>
                    <th className="px-2 py-1.5 text-right">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {rows.map((row) => (
                    <tr
                      key={row.normalized}
                      className={row.matched ? "bg-emerald-500/[0.04]" : "bg-red-500/[0.08]"}
                    >
                      <td className="px-2.5 py-1.5 text-zinc-200">{row.sourceValue ?? "—"}</td>
                      <td className="px-2.5 py-1.5 text-zinc-200">{row.draftValue ?? "—"}</td>
                      <td className="px-2 py-1.5 text-right">
                        {row.matched ? (
                          <CheckCircle2
                            className="ml-auto h-3.5 w-3.5 text-emerald-400"
                            aria-label="Matched"
                          />
                        ) : (
                          <AlertTriangle
                            className="ml-auto h-3.5 w-3.5 text-red-400"
                            aria-label="Mismatch"
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Ungrounded / Legal Warnings */}
        {post.factAudit.ungroundedClaims.length > 0 || post.factAudit.defamationFlags.length > 0 ? (
          <div className="space-y-1.5 rounded-sm border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200">
            <p className="font-mono text-[10px] uppercase text-red-300">Audit Warnings</p>
            {[...post.factAudit.ungroundedClaims, ...post.factAudit.defamationFlags].map((w) => (
              <p key={w} className="leading-snug">
                • {w}
              </p>
            ))}
          </div>
        ) : null}

        {/* Clickable Original Sources */}
        <div>
          <p className="mb-2 text-xs font-medium text-zinc-300">Original Sources (5s Verify)</p>
          {post.sources.length === 0 ? (
            <p className="text-[11px] text-zinc-400">No source URLs linked.</p>
          ) : (
            <ul className="space-y-1.5">
              {post.sources.map((src) => (
                <li key={src.sourceUrl}>
                  <a
                    href={src.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-sm border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <span className="truncate">{src.sourceName}</span>
                    <ExternalLink
                      className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Collapsible Ad Decision Trace Accordion */}
        <div className="rounded-sm border border-white/10 bg-zinc-950/60">
          <button
            type="button"
            aria-expanded={traceOpen}
            onClick={() => setTraceOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-zinc-200"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Ad Decision Trace
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 text-zinc-400 transition-transform",
                traceOpen ? "rotate-180" : "",
              )}
              aria-hidden="true"
            />
          </button>

          {traceOpen ? (
            <div className="space-y-2 border-t border-white/8 px-3 py-2.5 text-[11px] text-zinc-300">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Outcome</span>
                <Badge variant={trace?.active ? "amber" : post.sponsorSafe ? "neutral" : "crimson"}>
                  {trace?.active ? "SPONSORED" : (trace?.reason ?? "NO_ELIGIBLE_FLIGHT")}
                </Badge>
              </div>
              {trace?.flightId ? (
                <p className="font-mono text-[10px] text-zinc-400">Flight: {trace.flightId}</p>
              ) : null}
              {trace?.steps?.map((step) => (
                <p key={step} className="leading-snug text-zinc-400">
                  {step}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
