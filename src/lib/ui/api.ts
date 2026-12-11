"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Result } from "@/types/contracts";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api" + path, { cache: "no-store", ...init });
  const result = await response.json().catch(() => null) as Result<T> | null;
  if (!response.ok || !result || "error" in result) {
    const message = result && "error" in result ? result.error.message
      : response.status === 413 ? "La foto supera el tamaño que puede recibir este servidor."
      : "No pudimos completar la solicitud. Inténtalo de nuevo.";
    throw new Error(message);
  }
  return result.data;
}

export function json(method: "POST" | "PATCH", data?: unknown): RequestInit {
  return data === undefined ? { method } : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  };
}

export function failure(error: unknown) {
  return error instanceof Error ? error.message : "No se pudo conectar. Inténtalo de nuevo.";
}

export function useData<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>();
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((count) => count + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void api<T>(path, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ path, data }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ path, error: failure(error) }); });
    return () => controller.abort();
  }, [path, version]);

  return { ...(state?.path === path ? state : undefined), reload };
}

export function usePostgres(table: "notifications" | "messages", filter: string, reload: () => void) {
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel(table + ":" + filter + ":" + crypto.randomUUID())
      .on("postgres_changes", { event: "INSERT", schema: "public", table, filter }, reload);
    if (table === "notifications") {
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table, filter }, reload);
    }
    channel.subscribe((status) => { if (status === "SUBSCRIBED") reload(); });
    return () => { void supabase.removeChannel(channel); };
  }, [table, filter, reload]);
}
