"use client";

import { Activity, FileSpreadsheet, LayoutGrid, Megaphone, Newspaper, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";

interface CommandItem {
  id: string;
  label: string;
  section: string;
  href: string;
  shortcut: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const COMMAND_ITEMS: readonly CommandItem[] = [
  {
    id: "newsroom",
    label: "Newsroom Hub",
    section: "Approval Queue & Fact-Audit Desk",
    href: "/app/newsroom",
    shortcut: "G N",
    icon: Newspaper,
  },
  {
    id: "design-studio",
    label: "Design DNA Studio",
    section: "6-Platform Preview Matrix & Token Versioning",
    href: "/app/design-studio",
    shortcut: "G D",
    icon: LayoutGrid,
  },
  {
    id: "ad-ops",
    label: "PR Ad-Ops Console",
    section: "Advertisers, Flights & Kill Switch",
    href: "/app/ad-ops",
    shortcut: "G A",
    icon: Megaphone,
  },
  {
    id: "pop-reports",
    label: "Proof-of-Performance",
    section: "Client Billing & PDF/CSV Exports",
    href: "/app/pop-reports",
    shortcut: "G P",
    icon: FileSpreadsheet,
  },
  {
    id: "system",
    label: "Sources & Pipeline Health",
    section: "BD Feeds, Queue Depth & Daily AI Spend",
    href: "/app/system",
    shortcut: "G S",
    icon: Activity,
  },
];

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMAND_ITEMS;
    return COMMAND_ITEMS.filter(
      (item) => item.label.toLowerCase().includes(q) || item.section.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (!open) return;

      if (e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
        return;
      }
      if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        const target = filtered[activeIndex];
        if (target) {
          onOpenChange(false);
          router.push(target.href);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, filtered, onOpenChange, open, router]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-24 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-white/15 bg-[#0F1115]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-white/8 px-3.5 py-3">
          <Search className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to workspace view..."
            aria-label="Search commands"
            className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <kbd className="rounded-sm border border-white/10 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            ESC
          </kbd>
        </div>

        <ul className="max-h-72 overflow-y-auto p-1.5" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-zinc-400">No matching routes.</li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onOpenChange(false);
                      router.push(item.href);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md px-3 py-2 text-left transition-colors",
                      isSelected ? "bg-white/8 text-zinc-100" : "text-zinc-300 hover:bg-white/5",
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-emerald-400" aria-hidden={true} />
                      <span>
                        <span className="block text-sm font-medium">{item.label}</span>
                        <span className="block text-[11px] text-zinc-400">{item.section}</span>
                      </span>
                    </span>
                    <kbd className="rounded-sm border border-white/10 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {item.shortcut}
                    </kbd>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
