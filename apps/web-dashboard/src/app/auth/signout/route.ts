import { NextResponse, type NextRequest } from "next/server";
import { ACTIVE_BRAND_COOKIE, ACTIVE_ORG_COOKIE } from "@/lib/auth/org-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();

  const origin = new URL(request.url).origin;
  const response = NextResponse.redirect(`${origin}/login`, { status: 303 });
  response.cookies.delete(ACTIVE_ORG_COOKIE);
  response.cookies.delete(ACTIVE_BRAND_COOKIE);
  return response;
}
