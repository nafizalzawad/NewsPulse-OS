import { Shield } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#09090B] px-4 py-12">
      <div className="mb-8 flex flex-col items-center text-center">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/10 font-mono text-sm font-bold text-emerald-400">
          NP
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">
          NewsPulse OS Control Plane
        </h1>
        <p className="mt-1.5 max-w-sm text-sm text-zinc-400">
          Precision editorial approval desk, tokenized design studio, and deterministic PR AdOps.
        </p>
      </div>

      {params.error === "auth_callback_failed" ? (
        <div
          role="alert"
          className="mb-4 w-full max-w-md rounded-md border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
        >
          Magic link verification failed or expired. Request a new link below.
        </div>
      ) : null}

      <LoginForm nextPath={params.next ?? "/app/newsroom"} />

      <div className="mt-8 flex items-center gap-2 font-mono text-[11px] text-zinc-400">
        <Shield className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
        <span>Asia/Dhaka (BST) operational window · v2.0</span>
      </div>
    </main>
  );
}
