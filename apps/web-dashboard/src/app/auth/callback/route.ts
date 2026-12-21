import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Exchange Supabase PKCE magic-link / OAuth code for HTTP session cookies.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextRaw = searchParams.get("next") ?? "/app/newsroom";
  const isSafeAppPath =
    /^\/app(?:\/[A-Za-z0-9\-_/?=&%]*)?$/.test(nextRaw) &&
    !nextRaw.includes("..") &&
    !nextRaw.includes("\\") &&
    !nextRaw.startsWith("//");
  const safeNext = isSafeAppPath ? nextRaw : "/app/newsroom";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
