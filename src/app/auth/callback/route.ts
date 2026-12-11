import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/supabase/redirect";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const origin = process.env.APP_ORIGIN || request.nextUrl.origin;
  const failure = new URL("/login?error=confirmation", origin);
  const path = safeNextPath(request.nextUrl.searchParams.get("next"));
  let destination = failure;
  if ((code || tokenHash) && hasSupabaseConfig) {
    const supabase = await createSupabaseServerClient();
    const auth = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "email" });
    if (!auth.error) destination = new URL(path, origin);
  }
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
