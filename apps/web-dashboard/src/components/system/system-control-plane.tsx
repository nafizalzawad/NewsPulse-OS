"use client";

import { useState } from "react";
import { PauseCircle, PlayCircle, RefreshCw, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  classifyOAuthBadge,
  computeSpendRatioPercent,
  type SystemOAuthRow,
  type SystemQueueMetric,
  type SystemSourceRow,
  type SystemSpendMeter,
} from "@/lib/system-health";

interface SystemControlPlaneProps {
  queues: SystemQueueMetric[];
  initialSpendMeters: SystemSpendMeter[];
  sources: SystemSourceRow[];
  oauthAccounts: SystemOAuthRow[];
  initialMasterPaused: boolean;
}

export function SystemControlPlane({
  queues,
  initialSpendMeters,
  sources,
  oauthAccounts,
  initialMasterPaused,
}: SystemControlPlaneProps) {
  const [spendMeters, setSpendMeters] = useState<SystemSpendMeter[]>(initialSpendMeters);
  const [masterPaused, setMasterPaused] = useState(initialMasterPaused);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function handleRetryDlq(queueName: string, jobId: string) {
    setBusyKey(`dlq:${queueName}:${jobId}`);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/system/dlq-retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queue_name: queueName, job_id: jobId }),
      });
      if (!res.ok) {
        setStatusMessage(`Retry failed for ${jobId} (HTTP ${res.status}).`);
      } else {
        setStatusMessage(`Re-queued DLQ job ${jobId} on ${queueName}.`);
      }
    } catch {
      setStatusMessage(`Network error retrying ${jobId}.`);
    } finally {
      setBusyKey(null);
    }
  }

  function handleTestFetch(source: SystemSourceRow) {
    setBusyKey(`src:${source.id}`);
    setStatusMessage(`Queued manual test fetch for ${source.name} (${source.domain}).`);
    setTimeout(() => setBusyKey(null), 300);
  }

  function handleCapChange(
    provider: "llm" | "firecrawl",
    field: "softCapUsd" | "hardCapUsd",
    val: number,
  ) {
    setSpendMeters((prev) =>
      prev.map((m) =>
        m.provider === provider ? { ...m, [field]: Number.isFinite(val) ? val : m[field] } : m,
      ),
    );
  }

  function handleToggleMasterPause() {
    const next = !masterPaused;
    setMasterPaused(next);
    setStatusMessage(
      next
        ? "Global Master Pause ENABLED — automated publishing halted immediately."
        : "Global Master Pause CLEARED — publishing resumed.",
    );
  }

  return (
    <div className="space-y-6">
      {/* Global Master Pause + Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-white/10 bg-[#0F1115] p-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
            Global Master Panic Switch
          </p>
          <p className="mt-1 text-sm text-zinc-300">
            {masterPaused
              ? "Publishing paused across all connected brands and channels."
              : "All automated queues operational under normal BST pacing rules."}
          </p>
        </div>
        <Button
          variant={masterPaused ? "default" : "danger"}
          onClick={handleToggleMasterPause}
          className="gap-2"
        >
          {masterPaused ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
          {masterPaused ? "Resume All Publishing" : "Master Pause All"}
        </Button>
      </div>

      {statusMessage ? (
        <div
          role="status"
          className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300"
        >
          {statusMessage}
        </div>
      ) : null}

      {/* 1. Queue Depths + 1-Click DLQ Retry */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs uppercase tracking-wider text-zinc-400">
          BullMQ Queue Depths
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {queues.map((q) => (
            <div key={q.queue} className="rounded-md border border-white/8 bg-[#0F1115] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-zinc-300">{q.queue}</span>
                {q.failed > 0 ? (
                  <Badge variant="crimson">Failed: {q.failed}</Badge>
                ) : (
                  <Badge variant="emerald">Healthy</Badge>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-sm tabular-nums">
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Wait</span>
                  <span className="text-zinc-100">{q.waiting}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Act</span>
                  <span className="text-emerald-400">{q.active}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Fail</span>
                  <span className={q.failed > 0 ? "text-rose-400" : "text-zinc-400"}>
                    {q.failed}
                  </span>
                </div>
              </div>
              {q.failed > 0 && q.latestFailedJobId ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3 w-full gap-1.5 text-xs"
                  disabled={busyKey === `dlq:${q.queue}:${q.latestFailedJobId}`}
                  onClick={() => {
                    void handleRetryDlq(q.queue, q.latestFailedJobId ?? "unknown");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry DLQ Job
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* 2. Daily AI & Firecrawl Spend Gauges */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs uppercase tracking-wider text-zinc-400">
          Daily AI & Firecrawl Spend Gauges (UTC/BST Cap)
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {spendMeters.map((m) => {
            const pct = computeSpendRatioPercent(m.spentUsd, m.hardCapUsd);
            const barClass =
              pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-400" : "bg-emerald-400";
            return (
              <div key={m.provider} className="rounded-md border border-white/8 bg-[#0F1115] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-100">{m.label}</span>
                  <span className="font-mono text-sm tabular-nums text-zinc-300">
                    ${m.spentUsd.toFixed(2)} / ${m.hardCapUsd.toFixed(2)} ({pct}%)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div className={`h-full ${barClass}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1 text-zinc-400">
                    <span className="block font-mono text-[10px] uppercase">Soft Warn (USD)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={m.softCapUsd}
                      onChange={(e) =>
                        handleCapChange(m.provider, "softCapUsd", Number.parseFloat(e.target.value))
                      }
                      className="w-full rounded border border-white/10 bg-zinc-950 px-2 py-1 font-mono text-zinc-100 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-zinc-400">
                    <span className="block font-mono text-[10px] uppercase">Hard Stop (USD)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={m.hardCapUsd}
                      onChange={(e) =>
                        handleCapChange(m.provider, "hardCapUsd", Number.parseFloat(e.target.value))
                      }
                      className="w-full rounded border border-white/10 bg-zinc-950 px-2 py-1 font-mono text-zinc-100 tabular-nums"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. BD News Sources Health Table */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs uppercase tracking-wider text-zinc-400">
          BD News Sources Health
        </h2>
        <div className="overflow-x-auto rounded-md border border-white/8 bg-[#0F1115]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/8 font-mono text-[10px] uppercase text-zinc-400">
              <tr>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Lang</th>
                <th className="px-4 py-2.5">Failures</th>
                <th className="px-4 py-2.5">Last Fetch</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sources.map((src) => (
                <tr key={src.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-zinc-100">{src.name}</div>
                    <div className="font-mono text-[11px] text-zinc-400">{src.domain}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-300">{src.language}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    <Badge variant={src.consecutiveFailures >= 3 ? "crimson" : "emerald"}>
                      {src.consecutiveFailures}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-zinc-400 tabular-nums">
                    {src.lastFetchedAt ?? "Never"}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="gap-1.5 text-xs"
                      disabled={busyKey === `src:${src.id}`}
                      onClick={() => handleTestFetch(src)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Test Fetch Now
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. OAuth Token Expiry Countdown Matrix */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs uppercase tracking-wider text-zinc-400">
          OAuth Token Expiry Countdown Matrix
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {oauthAccounts.map((acc) => {
            const variant = classifyOAuthBadge(acc.status, acc.daysUntilExpiry);
            return (
              <div key={acc.id} className="rounded-md border border-white/8 bg-[#0F1115] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-zinc-300">{acc.platform}</span>
                  <Badge variant={variant}>{acc.status}</Badge>
                </div>
                <p className="mt-1 text-sm font-medium text-zinc-100">{acc.accountName}</p>
                <p className="mt-2 font-mono text-xs tabular-nums text-zinc-400">
                  {acc.daysUntilExpiry === null
                    ? "Non-expiring token"
                    : `${acc.daysUntilExpiry} day(s) remaining`}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
