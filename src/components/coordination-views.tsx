"use client";

import { ArrowLeft, ArrowRight, Bell, Check, LogOut, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { api, failure, json, useData, usePostgres } from "@/lib/ui/api";
import { matchStatuses, type Decision, type MatchCard, type MatchStatus, type Notification, type Page, type Profile, type ReportCard } from "@/types/contracts";
import { Pagination } from "./report-views";
import { civilDate, Empty, dateTime, notificationLabels, notificationLink, ReportThumbnail, Status, Workspace } from "./workspace";

const matchLabels: Record<MatchStatus, string> = {
  suggested: "Sugerida", connected: "En coordinación", dismissed: "Descartada", resolved: "Entrega confirmada", expired: "Cerrada",
};

const decisionLabels: Record<Decision, string> = {
  accepted: "Aceptada", pending: "Pendiente", rejected: "Descartada",
};

export function NotificationSync({ userId, reload }: { userId: string; reload: () => void }) {
  usePostgres("notifications", "user_id=eq." + userId, reload);
  return null;
}

export function useActiveRefresh(reload: () => void) {
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [reload]);
}

export function Matches() {
  const [filter, setFilter] = useState<MatchStatus | "">("");
  const [cursor, setCursor] = useState<string>();
  const profile = useData<Profile>("/profile");
  const params = new URLSearchParams();
  if (filter) params.set("status", filter);
  if (cursor) params.set("cursor", cursor);
  const { data, error, reload } = useData<Page<MatchCard>>("/matches?" + params);
  useActiveRefresh(reload);

  return <Workspace title="Coincidencias" subtitle="Compara los reportes sugeridos para tus objetos.">
    {profile.data && <NotificationSync userId={profile.data.id} reload={reload} />}
    <div className="inline mb-4">
      <label className="field">Estado
        <select value={filter} onChange={(event) => { setFilter(event.target.value as MatchStatus | ""); setCursor(undefined); }}>
          <option value="">Todos</option>
          {matchStatuses.map((status) => <option key={status} value={status}>{matchLabels[status]}</option>)}
        </select>
      </label>
    </div>
    {data ? <>
      {data.items.length ? <ul className="stack" aria-label="Coincidencias sugeridas">
        {data.items.map((match) => <li key={match.id}>
          <Link href={"/app/matches/" + match.id} className="list-row">
            <Sparkles size={21} aria-hidden="true" />
            <div className="min-w-0">
              <strong className="break-words">{match.ownReport.title} · {match.otherReport.title}</strong>
              <p>{matchLabels[match.status]} · Similitud {Math.round(match.score * 100)} / 100</p>
            </div>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </li>)}
      </ul> : <Empty title="No hay coincidencias en esta vista" description="Cuando aparezca un reporte compatible podrás compararlo aquí." />}
      <Pagination cursor={cursor} next={data.nextCursor} change={setCursor} />
    </> : <LoadingState error={error} reload={reload} />}
  </Workspace>;
}

function ComparedReport({ label, report }: { label: string; report: ReportCard }) {
  return <article className="report-card min-w-0">
    <ReportThumbnail report={report} />
    <div className="card-copy stack">
      <span className="eyebrow subtle">{label}</span>
      <h3 className="break-words">{report.title}</h3>
      <span className="muted">{report.zoneLabel} · {civilDate(report.eventDate)}</span>
      <span className="detail-text">{report.description}</span>
      {(report.brand || report.colors.length > 0) && <small>{[report.brand, ...report.colors].filter(Boolean).join(" · ")}</small>}
    </div>
  </article>;
}

export function MatchView({ id }: { id: string }) {
  const profile = useData<Profile>("/profile");
  const path = "/matches/" + encodeURIComponent(id);
  const { data, error, reload } = useData<MatchCard>(path);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  useActiveRefresh(reload);

  async function decide(decision: "accepted" | "rejected") {
    setBusy(true);
    setActionError(undefined);
    try {
      await api<MatchCard>(path + "/decision", json("POST", { decision }));
    } catch (error) {
      setActionError(failure(error));
    } finally {
      setBusy(false);
      reload();
    }
  }

  return <Workspace title="Comparar reportes" section="Coincidencias"
    action={<Link href="/app/matches" className="text-link"><ArrowLeft size={16} /> Volver</Link>}>
    {profile.data && <NotificationSync userId={profile.data.id} reload={reload} />}
    {data ? <div className="stack">
      <section className="panel stack">
        <div className="inline-spread flex-wrap">
          <div className="stack">
            <h2>Posible coincidencia, no verificada</h2>
            <span className="muted">{matchLabels[data.status]}</span>
          </div>
          <div><p className="eyebrow">Puntaje de similitud</p><p className="score mt-2">{Math.round(data.score * 100)} / 100</p></div>
        </div>
        {data.reasons.length > 0 && <ul className="reasons" aria-label="Razones de la coincidencia">
          {data.reasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>}
      </section>
      <div className="columns">
        <ComparedReport report={data.ownReport} label="Tu reporte" />
        <ComparedReport report={data.otherReport} label="Reporte compatible" />
      </div>
      <section className="panel stack">
        <h2>Decisión</h2>
        <div className="inline"><span className="badge">Tú · {decisionLabels[data.myDecision]}</span>
          <span className="badge">Otra persona · {decisionLabels[data.otherDecision]}</span></div>
        {data.status === "suggested" && <p className="notice">
          {data.myDecision === "accepted" ? "Ya aceptaste. Te avisaremos si la otra persona acepta."
            : "La conversación se abre cuando ambas personas aceptan."}
        </p>}
        {actionError && <Status error={actionError} />}
        {data.status === "suggested" && <div className="inline">
          {data.myDecision === "pending" && <button className="button button-primary" disabled={busy} onClick={() => void decide("accepted")}>
            <Check size={16} /> Aceptar coincidencia
          </button>}
          <button className="button button-outline" disabled={busy} onClick={() => void decide("rejected")}>Descartar coincidencia</button>
        </div>}
        {data.conversationId && <div><Link className="button button-primary" href={"/app/chat/" + data.conversationId}>
          <MessageCircle size={16} /> {data.status === "connected" ? "Abrir conversación" : "Ver historial"}
        </Link></div>}
      </section>
    </div> : <LoadingState error={error} reload={reload} />}
  </Workspace>;
}

export function Notifications() {
  const [unread, setUnread] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const profile = useData<Profile>("/profile");
  const params = new URLSearchParams({ unread: String(unread) });
  if (cursor) params.set("cursor", cursor);
  const { data, error, reload } = useData<Page<Notification>>("/notifications?" + params);

  async function markRead(id: string) {
    setActionError(undefined);
    try {
      await api<Notification>("/notifications/" + id + "/read", { ...json("POST"), keepalive: true });
      reload();
    } catch (error) {
      setActionError(failure(error));
    }
  }

  return <Workspace title="Notificaciones" subtitle="Sigue las coincidencias, mensajes y confirmaciones de entrega.">
    {profile.data && <NotificationSync userId={profile.data.id} reload={reload} />}
    <label className="check mb-4"><input type="checkbox" checked={unread}
      onChange={(event) => { setUnread(event.target.checked); setCursor(undefined); }} /> Solo sin leer</label>
    {actionError && <Status error={actionError} />}
    {data ? <>
      {data.items.length ? <ul className="stack" aria-label="Historial de notificaciones">
        {data.items.map((item) => <li key={item.id} className="list-row flex-wrap">
          <Bell size={19} aria-hidden="true" />
          <Link className="min-w-0 flex-1" href={notificationLink(item)} onClick={() => {
            if (!item.readAt) void markRead(item.id);
          }}>
            <strong>{notificationLabels[item.type]}</strong>
            <p><time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time>{!item.readAt && " · Nueva"}</p>
          </Link>
          {!item.readAt && <button className="button button-outline button-small" onClick={() => void markRead(item.id)}>Marcar como leída</button>}
        </li>)}
      </ul> : <Empty title={unread ? "Estás al día" : "Todavía no hay notificaciones"}
        description={unread ? "Aquí aparecerán los avisos que tengas pendientes." : "Te avisaremos cuando haya actividad en tus reportes."} />}
      <Pagination cursor={cursor} next={data.nextCursor} change={setCursor} />
    </> : <LoadingState error={error} reload={reload} />}
  </Workspace>;
}

export function LoadingState({ error, reload }: { error?: string; reload: () => void }) {
  return <div className="stack">
    <Status error={error} />
    {error && <div><button className="button button-outline" onClick={reload}>Reintentar</button></div>}
  </div>;
}

export function Settings() {
  const { data, error, reload } = useData<Profile>("/profile");
  const [busy, setBusy] = useState<"profile" | "logout">();
  const [notice, setNotice] = useState<string>();
  const [actionError, setActionError] = useState<string>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = String(new FormData(event.currentTarget).get("displayName") ?? "").trim();
    setBusy("profile");
    setActionError(undefined);
    setNotice(undefined);
    try {
      await api<Profile>("/profile", json("PATCH", { displayName }));
      setNotice("Guardamos tu nombre visible.");
      reload();
    } catch (error) {
      setActionError(failure(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function logout() {
    setBusy("logout");
    setActionError(undefined);
    try {
      const { error } = await getSupabaseBrowserClient().auth.signOut({ scope: "local" });
      if (error) throw new Error("No pudimos cerrar tu sesión. Inténtalo de nuevo.");
      window.location.replace("/login");
    } catch (error) {
      setActionError(failure(error));
      setBusy(undefined);
    }
  }

  return <Workspace title="Configuración" subtitle="Elige cómo aparece tu nombre cuando coordinas una entrega.">
    <div className="form stack">
      {data ? <form className="panel stack" onSubmit={save}>
        <h2>Tu perfil</h2>
        <label className="field">Nombre visible<input name="displayName" autoComplete="nickname" defaultValue={data.displayName} minLength={2} maxLength={60} required /></label>
        <div><button className="button button-primary" disabled={Boolean(busy)}>{busy === "profile" ? "Guardando…" : "Guardar cambios"}</button></div>
        {notice && <p className="notice" role="status">{notice}</p>}
      </form> : <LoadingState error={error} reload={reload} />}
      <section className="panel stack">
        <h2 className="inline"><ShieldCheck size={18} /> Privacidad</h2>
        <p className="muted">Tu nombre visible se comparte con la persona con quien coordinas. Los detalles privados del reporte solo aparecen en tu cuenta.</p>
      </section>
      {actionError && <Status error={actionError} />}
      <div><button className="button button-outline" disabled={Boolean(busy)} onClick={() => void logout()}>
        <LogOut size={16} /> Cerrar sesión
      </button></div>
    </div>
  </Workspace>;
}
