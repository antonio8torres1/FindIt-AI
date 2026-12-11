import { AuthForm } from "@/components/auth-form";
import { Shell } from "@/components/shell";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/supabase/redirect";

export const metadata = { title: "Iniciar sesión" };

export default async function Login({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const search = await searchParams;
  const message = search.error ? "El enlace de acceso ya no es válido. Intenta iniciar sesión." : undefined;
  return <Shell><AuthForm register={false} next={safeNextPath(search.next ?? null)} available={hasSupabaseConfig} message={message} /></Shell>;
}
