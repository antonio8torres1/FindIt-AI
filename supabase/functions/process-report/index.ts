import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { z } from "npm:zod@4.3.6";
import { demoEmbedding, describeObject } from "../_shared/analysis.ts";
import { analyzeImage, createLiveEmbedding, type VisualAttributes } from "../_shared/provider.ts";

const incoming = z.strictObject({ reportId: z.uuid() });
const claimSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("processing"), token: z.uuid().optional(), revision: z.number().optional(),
    title: z.string().optional(), description: z.string().optional(), category: z.string().optional(),
    colors: z.array(z.string()).optional(), brand: z.string().nullable().optional(), photo_path: z.string().nullable().optional() }),
  z.object({ status: z.literal("ready"), degradedVision: z.boolean().optional() }),
  z.object({ status: z.literal("failed"), error_code: z.string().optional() }),
]);

const bucket = "report-images";
const limits = { body: 1024, photo: 5 * 1024 * 1024 };
const stateErrors: Record<string, number> = { PT400: 400, PT404: 404, PT409: 409, PT429: 429 };

const errors: Record<number, { code: string; message: string }> = {
  400: { code: "VALIDATION_ERROR", message: "La solicitud de análisis no es válida." },
  401: { code: "AUTH_REQUIRED", message: "Inicia sesión para continuar." },
  404: { code: "NOT_FOUND", message: "No encontramos ese reporte." },
  405: { code: "METHOD_NOT_ALLOWED", message: "La acción no está disponible." },
  409: { code: "STATE_CONFLICT", message: "El reporte cambió. Actualiza antes de reintentar." },
  429: { code: "RATE_LIMITED", message: "Has alcanzado el límite de intentos. Inténtalo más tarde." },
  503: { code: "AI_UNAVAILABLE", message: "El análisis no está disponible. Tu reporte se conservó." },
};

function response(body: unknown, status: number, headers?: HeadersInit) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

function failure(status: number, code?: string) {
  const error = errors[status] ?? errors[503];
  return response({ error: code ? { ...error, code } : error }, status,
    status === 429 ? { "Retry-After": "600" } : undefined);
}

async function readBody(request: Request) {
  if (request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json"
    || Number(request.headers.get("Content-Length")) > limits.body) throw new Error("Invalid request");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limits.body) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Request too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    return incoming.parse(JSON.parse(text + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}

function configuration() {
  const url = Deno.env.get("SUPABASE_URL");
  const publicKey = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY");
  const privilegedKey = defaultKey("SUPABASE_SECRET_KEYS") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !publicKey || !privilegedKey) throw new Error("Missing configuration");
  return { url, publicKey, privilegedKey };
}

function defaultKey(variable: string) {
  const raw = Deno.env.get(variable);
  if (!raw) return undefined;
  const values = z.object({ default: z.string().min(1).optional() }).parse(JSON.parse(raw));
  return values.default;
}

const fetchWithTimeout: typeof fetch = (input, init) => fetch(input, {
  ...init,
  signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
});
const supabaseOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fetchWithTimeout },
};

async function processRequest(request: Request) {
  if (request.method !== "POST") return failure(405);

  const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s,]+)$/iu)?.[1];
  if (!token) return failure(401);

  let reportId: string;
  try {
    ({ reportId } = await readBody(request));
  } catch {
    return failure(400);
  }

  const config = configuration();
  const auth = createClient(config.url, config.publicKey, supabaseOptions);
  // The platform gateway is optional. Every caller is authenticated against
  // the project's Auth service, including on self-hosted/local deployments.
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError?.status === 0 || (authError?.status ?? 0) >= 500) return failure(503);
  if (!user || authError) return failure(401);

  const db = createClient(config.url, config.privilegedKey, supabaseOptions);
  const { data, error } = await db.rpc("claim_analysis", { p_actor_id: user.id, p_report_id: reportId });
  if (error) return failure(stateErrors[error.code] ?? 503);
  const claim = claimSchema.parse(data);
  if (claim.status === "ready") {
    return response({ data: { reportId, status: "ready", degradedVision: claim.degradedVision } }, 200);
  }
  if (claim.status === "failed") {
    return failure(claim.error_code === "ATTEMPTS_EXHAUSTED" ? 409 : 503, claim.error_code);
  }
  if (!claim.token) return response({ data: { reportId, status: "processing" } }, 202);

  const ownership = { p_report_id: reportId, p_revision: z.number().int().positive().parse(claim.revision), p_token: claim.token };
  const mode = Deno.env.get("AI_MODE") ?? "live";
  const llmKey = Deno.env.get("OPENAI_API_KEY");
  const visionModel = Deno.env.get("AI_VISION_MODEL");
  const model = mode === "demo" ? "demo-hash-v1" : Deno.env.get("AI_EMBEDDING_MODEL") || "text-embedding-3-small";
  let visual: VisualAttributes | null = null;
  let visionStatus = "skipped";

  try {
    if (mode !== "demo" && (mode !== "live" || model !== "text-embedding-3-small" || !llmKey)) {
      throw new Error("Invalid AI configuration");
    }
    if (mode === "live" && llmKey && claim.photo_path) {
      try {
        if (!visionModel) throw new Error("Missing vision model");
        const { data: photo, error: downloadError } = await db.storage.from(bucket).download(claim.photo_path);
        if (downloadError || !photo || photo.size > limits.photo || !photo.size) throw new Error("Photo unavailable");
        visual = await analyzeImage(new Uint8Array(await photo.arrayBuffer()), llmKey, visionModel);
        visionStatus = "ready";
      } catch {
        visionStatus = "degraded";
      }
    }

    const description = describeObject([
      claim.category, claim.title, claim.description, claim.brand, ...(claim.colors ?? []),
      visual?.objectType, visual?.brand, visual?.material, visual?.shape,
      ...(visual?.colors ?? []), ...(visual?.visibleFeatures ?? []),
    ]);
    const embedding = mode === "demo"
      ? demoEmbedding(description)
      : await createLiveEmbedding(description, llmKey!, model);
    const { data: matches, error: finishError } = await db.rpc("finish_analysis_and_match", {
      ...ownership,
      p_attributes: { ...visual, vision_status: visionStatus },
      p_embedding: JSON.stringify(embedding),
      p_model: model,
      p_mode: mode,
    });
    if (finishError) {
      if (finishError.code === "PT409") return failure(409);
      throw new Error("Matching failed");
    }
    return response({ data: { reportId, status: "ready", newMatches: matches, degradedVision: visionStatus === "degraded" } }, 200);
  } catch {
    await db.rpc("fail_analysis", { ...ownership, p_error_code: "AI_UNAVAILABLE" });
    return failure(503);
  }
}

Deno.serve(async (request) => {
  const requestId = crypto.randomUUID();
  const start = performance.now();
  let output: Response;
  try {
    output = await processRequest(request);
  } catch {
    output = failure(503);
  }
  output.headers.set("X-Request-Id", requestId);
  console.info(JSON.stringify({ request_id: requestId, action: "process_report", duration_ms: Math.round(performance.now() - start), status: output.status }));
  return output;
});
