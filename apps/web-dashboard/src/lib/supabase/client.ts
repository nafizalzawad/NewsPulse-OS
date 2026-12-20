import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser-only Supabase SSR client (uses anon key ONLY — never service role).
 */
export function createSupabaseBrowserClient() {
  const url = process.env["NEXT_PUBLIC_SUPABASE_URL"];
  const anonKey = process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"];
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in client environment.",
    );
  }
  return createBrowserClient(url, anonKey);
}
