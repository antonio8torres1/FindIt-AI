import "server-only";

import type { PostgrestError, User } from "@supabase/supabase-js";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import type { Page } from "@/types/contracts";

const errors = {
  400: { code: "VALIDATION_ERROR", message: "Revisa los datos e inténtalo de nuevo." },
  401: { code: "AUTH_REQUIRED", message: "Inicia sesión para continuar." },
  403: { code: "FORBIDDEN", message: "No se pudo verificar el origen de la solicitud." },
  404: { code: "NOT_FOUND", message: "No encontramos ese recurso." },
  409: { code: "STATE_CONFLICT", message: "El estado cambió. Actualiza la página e inténtalo de nuevo." },
  413: { code: "FILE_TOO_LARGE", message: "La imagen es demasiado grande." },
  429: { code: "RATE_LIMITED", message: "Has alcanzado el límite de intentos. Inténtalo más tarde." },
  500: { code: "INTERNAL_ERROR", message: "Ocurrió un error. Inténtalo de nuevo." },
  503: { code: "SERVICE_UNAVAILABLE", message: "El servicio no está disponible por el momento." },
} as const;

export class HttpError extends Error {
  readonly code: string;

  constructor(readonly status: keyof typeof errors, message?: string, code?: string) {
    super(message ?? errors[status].message);
    this.code = code ?? errors[status].code;
  }
}

export type Context = {
  actor: User;
  db: ReturnType<typeof createSupabaseAdminClient>;
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
};

export function privateHeaders() {
  return { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
}

export function result<T>(data: T, status = 200) {
  return Response.json({ data }, { status, headers: privateHeaders() });
}

export function errorResult(error: unknown) {
  const safe = error instanceof HttpError ? error : error instanceof z.ZodError
    ? new HttpError(400)
    : new HttpError(500);
  const headers = new Headers(privateHeaders());
  return Response.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers });
}

const dbStatuses: Record<string, 400 | 403 | 404 | 409 | 429> = {
  PT400: 400, PT403: 403, PT404: 404, PT409: 409, PT429: 429, PGRST116: 404,
};

export function unwrap<T>(response: { data: T; error: null } | { data: null; error: PostgrestError }): T {
  if (response.error !== null) {
    const { error } = response;
    const detail = error.message === "REPORT_ALREADY_COORDINATING"
      ? "Cancela la coordinación activa de este objeto antes de conectar otra coincidencia."
      : error.message === "CONVERSATION_CLOSED"
        ? "La conversación está cerrada."
        : undefined;
    throw new HttpError(dbStatuses[error.code] ?? 500, detail);
  }
  return response.data;
}

export function required<T>(data: T): NonNullable<T> {
  if (data == null) throw new HttpError(404);
  return data;
}

export async function authenticate(request: Request): Promise<Context> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const configuredOrigin = process.env.APP_ORIGIN || (process.env.NODE_ENV === "production" ? "" : new URL(request.url).origin);
    const origin = request.headers.get("Origin");
    if (!origin || !configuredOrigin || origin !== new URL(configuredOrigin).origin) throw new HttpError(403);
  }

  if (!hasSupabaseConfig || !process.env.SUPABASE_SERVER_KEY) throw new HttpError(503);
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error?.status === 0 || (error?.status ?? 0) >= 500) throw new HttpError(503);
  if (!user || error) throw new HttpError(401);
  return { actor: user, supabase, db: createSupabaseAdminClient() };
}

export async function readBounded(request: Request, bytes: number) {
  if (Number(request.headers.get("Content-Length")) > bytes) throw new HttpError(413);
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);

  let total = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > bytes) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

export function requireContentType(request: Request, type: string) {
  const value = request.headers.get("Content-Type");
  if (value?.split(";", 1)[0].trim().toLowerCase() !== type) throw new HttpError(400);
  return value;
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>) {
  requireContentType(request, "application/json");
  const body = await readBounded(request, 8 * 1024);
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new HttpError(400);
  }
  return schema.parse(input);
}

const cursorSchema = z.strictObject({ created_at: z.iso.datetime({ offset: true }), id: z.uuid() });
type Cursor = z.infer<typeof cursorSchema>;
export const uuid = z.uuid();

export function pagination(url: URL) {
  const raw = url.searchParams.get("cursor");
  const limit = z.coerce.number().int().min(1).max(50).parse(url.searchParams.get("limit") ?? 20);
  if (raw === null) return { limit, position: null };
  if (!/^[a-zA-Z0-9_-]{1,200}$/u.test(raw)) throw new HttpError(400);
  try {
    const cursor = cursorSchema.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    return { limit, position: `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})` };
  } catch {
    throw new HttpError(400);
  }
}

export function page<Row extends Cursor, Item>(rows: Row[], limit: number, map: (row: Row) => Item): Page<Item> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map(map),
    nextCursor: rows.length > limit && last
      ? Buffer.from(JSON.stringify({ created_at: last.created_at, id: last.id })).toString("base64url")
      : null,
  };
}
