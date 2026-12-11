import "server-only";

import type { ProcessingResult, Result } from "@/types/contracts";
import { getSupabasePublicConfig } from "@/lib/supabase/env";
import { HttpError, privateHeaders, type Context } from "./http";

export async function processReport({ supabase, actor }: Context, reportId: string) {
  // getSession is used only to forward the access token after getUser verified the caller.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== actor.id) throw new HttpError(401);
  const { url, key } = getSupabasePublicConfig();
  let edge: Response;
  let body: Result<ProcessingResult>;
  try {
    edge = await fetch(new URL("/functions/v1/process-report", url), {
      method: "POST",
      headers: {
        apikey: key, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json",
      },
      body: JSON.stringify({ reportId }),
      cache: "no-store",
      signal: AbortSignal.timeout(50_000),
    });
    body = await edge.json();
  } catch {
    throw new HttpError(503, "El análisis no está disponible. Tu reporte se conservó.", "AI_UNAVAILABLE");
  }
  if (![200, 202, 400, 401, 404, 409, 429, 503].includes(edge.status)
    || !body || typeof body !== "object" || (!("data" in body) && !("error" in body))) {
    throw new HttpError(503, "El análisis no está disponible. Tu reporte se conservó.", "AI_UNAVAILABLE");
  }
  const headers = new Headers(privateHeaders());
  if (edge.status === 429) headers.set("Retry-After", "600");
  return Response.json(body, { status: edge.status, headers });
}
