import { AuthForm } from "@/components/auth-form";
import { Shell } from "@/components/shell";
import { hasSupabaseConfig } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/supabase/redirect";

export const metadata = { title: "Crear cuenta" };

export default async function Register({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <Shell><AuthForm register next={safeNextPath(next ?? null)} available={hasSupabaseConfig} /></Shell>;
}
