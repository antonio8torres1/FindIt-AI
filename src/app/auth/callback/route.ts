import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/supabase/redirect";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = process.env.APP_ORIGIN || request.nextUrl.origin;
  const failure = new URL("/login?error=confirmation", origin);
  if (!code || !hasSupabaseConfig) return NextResponse.redirect(failure);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  const path = safeNextPath(request.nextUrl.searchParams.get("next"));
  const response = NextResponse.redirect(error ? failure : new URL(path, origin));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
