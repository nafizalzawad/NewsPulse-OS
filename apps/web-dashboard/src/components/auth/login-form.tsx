"use client";

import { ArrowRight, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type AuthMode = "password" | "magic-link";

export interface LoginFormProps {
  nextPath?: string;
}

export function LoginForm({ nextPath = "/app/newsroom" }: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const safeNext = nextPath.startsWith("/app") ? nextPath : "/app/newsroom";

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const supabase = createSupabaseBrowserClient();

        if (mode === "password") {
          const { error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (error) {
            setMessage({ kind: "error", text: error.message });
            return;
          }
          router.replace(safeNext);
          router.refresh();
          return;
        }

        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: redirectTo },
        });
        if (error) {
          setMessage({ kind: "error", text: error.message });
          return;
        }
        setMessage({
          kind: "success",
          text: "Magic link dispatched. Check your inbox to complete sign-in.",
        });
      } catch (err) {
        setMessage({
          kind: "error",
          text: err instanceof Error ? err.message : "Unable to authenticate right now.",
        });
      }
    });
  };

  return (
    <div className="w-full max-w-md rounded-lg border border-white/10 bg-[#0F1115] p-6">
      <div className="mb-5 flex rounded-md border border-white/10 bg-zinc-950 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "password"}
          onClick={() => {
            setMode("password");
            setMessage(null);
          }}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
            mode === "password" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200",
          )}
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          Password
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "magic-link"}
          onClick={() => {
            setMode("magic-link");
            setMessage(null);
          }}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
            mode === "magic-link"
              ? "bg-zinc-800 text-zinc-100"
              : "text-zinc-400 hover:text-zinc-200",
          )}
        >
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          Magic Link
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300">
            Operator Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="editor@dhakapulse.media"
            className="h-10 w-full rounded-md border border-white/10 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-500/60"
          />
        </div>

        {mode === "password" ? (
          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter operator password"
              className="h-10 w-full rounded-md border border-white/10 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-500/60"
            />
          </div>
        ) : null}

        {message ? (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "rounded-md border px-3 py-2 text-xs leading-relaxed",
              message.kind === "error"
                ? "border-red-500/30 bg-red-500/10 text-red-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
            )}
          >
            {message.text}
          </div>
        ) : null}

        <Button type="submit" size="lg" disabled={isPending} className="w-full justify-between">
          <span>
            {isPending
              ? "Verifying session..."
              : mode === "password"
                ? "Sign in to Control Plane"
                : "Send Magic Link"}
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="mt-5 flex items-center gap-2 border-t border-white/8 pt-4 text-[11px] text-zinc-400">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
        <span>RLS-enforced multi-tenant session. Zero client-side service keys.</span>
      </div>
    </div>
  );
}
