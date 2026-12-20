"use client";

import { useEffect, useState } from "react";
import { formatBstClock } from "@/lib/utils";

export interface BstClockProps {
  initialLabel: string;
}

export function BstClock({ initialLabel }: BstClockProps) {
  const [label, setLabel] = useState(initialLabel);

  useEffect(() => {
    const tick = () => setLabel(formatBstClock(new Date()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span
      aria-label="Current Bangladesh Standard Time"
      className="inline-flex items-center gap-1.5 rounded-sm border border-white/10 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-300 tabular-nums"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
      {label}
    </span>
  );
}
