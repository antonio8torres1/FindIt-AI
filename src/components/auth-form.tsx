"use client";

import { ArrowRight, LogIn, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function AuthForm({ register, next, available, message }: {
  register: boolean;
  next: string;
  available: boolean;
  message?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);
  const [confirmation, setConfirmation] = useState(false);
  const Icon = register ? UserRoundPlus : LogIn;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    try {
      const { auth } = getSupabaseBrowserClient();
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", next);
      const result = register
        ? await auth.signUp({ email, password, options: {
            emailRedirectTo: callback.toString(),
            data: { display_name: String(form.get("displayName")).trim() },
          } })
        : await auth.signInWithPassword({ email, password });

      if (result.error) {
        if (result.error.code === "email_not_confirmed") setError("Confirma tu correo antes de iniciar sesión.");
        else if (result.error.code === "over_email_send_rate_limit" || result.error.status === 429) setError("Espera un momento e inténtalo de nuevo.");
        else setError(register ? "No pudimos crear tu cuenta. Revisa el correo y la contraseña." : "No pudimos iniciar sesión. Revisa tu correo y contraseña.");
      } else if (register && !result.data.session) {
        setConfirmation(true);
      } else {
        router.replace(next);
        router.refresh();
      }
    } catch {
      setError("No se pudo conectar. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="auth panel stack">
    <div className="eyebrow"><Icon size={15} /> Tu cuenta</div>
    <h1>{register ? "Crear cuenta" : "Iniciar sesión"}</h1>
    <p>{register ? "Únete a la comunidad de objetos perdidos y encontrados." : "Accede a tus reportes y coincidencias."}</p>
    {!available && <p className="notice">Este entorno necesita configurar Supabase para habilitar el acceso.</p>}
    {error && <p role="alert" className="alert">{error}</p>}
    {confirmation ? <p role="status" className="notice">Revisa tu correo y abre el enlace para activar tu cuenta.</p> :
      <form className="stack" onSubmit={submit}>
        {register && <label className="field">Nombre visible<input name="displayName" autoComplete="nickname" minLength={2} maxLength={50} required /></label>}
        <label className="field">Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
        <label className="field">Contraseña<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} required />
          {register && <small>Usa al menos ocho caracteres.</small>}</label>
        <button className="button button-primary" type="submit" disabled={!available || busy}>{busy ? "Conectando…" : register ? "Crear cuenta" : "Iniciar sesión"} <ArrowRight size={16} /></button>
      </form>}
    <Link className="text-link" href={(register ? "/login" : "/register") + "?next=" + encodeURIComponent(next)}>
      {register ? "Ya tengo cuenta" : "Crear una cuenta"} <ArrowRight size={15} />
    </Link>
  </section>;
}
