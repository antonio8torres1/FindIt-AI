"use client";

import { ArrowRight, Bell, Compass, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, failure, json, useData, usePostgres } from "@/lib/ui/api";
import type { Notification, OwnReport, Page, ProcessingResult, Profile, ReportCard } from "@/types/contracts";
import { categories } from "@/types/contracts";
import { categoryNames, civilDate, Empty, notificationLabels, Photo, ReportTile, reportStatuses, ReportTypeBadge, Status, Workspace } from "./workspace";

const processingLabels: Record<OwnReport["processingStatus"], string> = {
  pending: "Pendiente de análisis", processing: "Buscando coincidencias",
  ready: "Análisis completado", failed: "Análisis pendiente de reintento",
};

export function Dashboard() {
  const [cursor, setCursor] = useState<string>();
  const profile = useData<Profile>("/profile");
  const reports = useData<Page<OwnReport>>("/reports/mine" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
  return <Workspace title={profile.data ? "Hola, " + profile.data.displayName : "Mi espacio"} subtitle="Consulta tus reportes y sigue el estado de tus objetos."
    action={<Link className="button button-primary" href="/app/reports/new"><Plus size={17} /> Publicar reporte</Link>}>
    <div className="columns">
      <Link href="/app/matches" className="list-row"><Sparkles size={20} /><div><strong>Coincidencias</strong><p>Revisa las sugerencias de tus reportes.</p></div><ArrowRight size={17} /></Link>
      <Link href="/app/notifications" className="list-row"><Bell size={20} /><div><strong>Notificaciones</strong>{profile.data ? <DashboardAlerts userId={profile.data.id} /> : <p>Consulta actividad y mensajes nuevos.</p>}</div><ArrowRight size={17} /></Link>
    </div>
    <div className="block-heading"><h2>Mis objetos</h2><Link href="/app/explore" className="text-link"><Compass size={16} /> Explorar</Link></div>
    {reports.data ? <>
      {reports.data.items.length ? <div className="report-grid">{reports.data.items.map((item) => <ReportTile key={item.id} item={item} />)}</div> :
        <Empty title="Todavía no tienes reportes" description="Publica algo que perdiste o encontraste para empezar a buscar coincidencias." />}
      <Pagination cursor={cursor} next={reports.data.nextCursor} change={setCursor} />
    </> : <Status error={reports.error} />}
  </Workspace>;
}

function DashboardAlerts({ userId }: { userId: string }) {
  const { data, reload } = useData<Page<Notification>>("/notifications?unread=true&limit=1");
  usePostgres("notifications", "user_id=eq." + userId, reload);
  const latest = data?.items[0];
  return <p aria-live="polite">{latest ? notificationLabels[latest.type] : "Consulta actividad y mensajes nuevos."}</p>;
}

export function Pagination({ cursor, next, change }: {
  cursor?: string; next: string | null; change: (value: string | undefined) => void;
}) {
  if (!cursor && !next) return null;
  return <div className="inline block-heading">
    {cursor && <button className="button button-outline" onClick={() => change(undefined)}>Primera página</button>}
    {next && <button className="button button-outline" onClick={() => change(next)}>Siguiente página <ArrowRight size={16} /></button>}
  </div>;
}

export function Explore() {
  const [filter, setFilter] = useState("");
  const [cursor, setCursor] = useState<string>();
  const query = new URLSearchParams(filter);
  if (cursor) query.set("cursor", cursor);
  const reports = useData<Page<ReportCard>>("/reports?" + query.toString());

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parameters = new URLSearchParams();
    for (const [name, value] of form) if (typeof value === "string" && value.trim()) parameters.set(name, value.trim());
    setCursor(undefined);
    setFilter(parameters.toString());
  }

  return <Workspace title="Explorar objetos" subtitle="Busca entre los reportes activos de la comunidad.">
    <form className="filter-form panel" onSubmit={search}>
      <label className="field search-field">Buscar<input type="search" name="q" maxLength={80} placeholder="Ej. audífonos" /></label>
      <label className="field">Tipo<select name="type"><option value="">Todos</option><option value="lost">Perdidos</option><option value="found">Encontrados</option></select></label>
      <label className="field">Categoría<select name="category"><option value="">Todas</option>{categories.map((entry) => <option key={entry} value={entry}>{categoryNames[entry]}</option>)}</select></label>
      <label className="field">Zona<input name="zone" maxLength={70} placeholder="Ej. Biblioteca" /></label>
      <button className="button button-primary" type="submit">Buscar</button>
    </form>
    <div className="block-heading"><h2>Resultados</h2></div>
    {reports.data ? <>
      {reports.data.items.length ? <div className="report-grid">{reports.data.items.map((item) => <ReportTile key={item.id} item={item} />)}</div> :
        <Empty title="No hay reportes para esta búsqueda" description="Cambia los filtros o prueba con una descripción más breve." />}
      <Pagination cursor={cursor} next={reports.data.nextCursor} change={setCursor} />
    </> : <Status error={reports.error} />}
  </Workspace>;
}

export function ReportView({ id, analyze }: { id: string; analyze?: boolean }) {
  const { data, error, reload } = useData<ReportCard | OwnReport>("/reports/" + id);
  const [notice, setNotice] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const own = data && "revision" in data ? data : undefined;
  const [autoProcessing, setAutoProcessing] = useState(Boolean(analyze));

  useEffect(() => {
    if (!analyze) return;
    let current = true;
    void api<ProcessingResult>("/reports/" + id + "/process", json("POST"))
      .then((result) => {
        if (!current) return;
        if (result.status === "ready") setNotice(result.newMatches ? "Hay nuevas coincidencias." : "Análisis completado.");
        else if (result.status === "processing") setNotice("El análisis está en curso.");
      })
      .catch((error: unknown) => { if (current) setActionError(failure(error)); })
      .finally(() => {
        if (!current) return;
        setAutoProcessing(false);
        reload();
        const url = new URL(window.location.href);
        url.searchParams.delete("analizar");
        window.history.replaceState(null, "", url);
      });
    return () => { current = false; };
  }, [analyze, id, reload]);

  const processing = own?.processingStatus === "processing";
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(reload, 3000);
    return () => window.clearInterval(timer);
  }, [processing, reload]);

  async function action(name: "archive" | "process") {
    setBusy(true);
    setActionError(undefined);
    setNotice(undefined);
    try {
      if (name === "process") {
        const result = await api<ProcessingResult>("/reports/" + id + "/process", json("POST"));
        if (result.status === "ready") setNotice(result.newMatches ? "Hay nuevas coincidencias." : "Análisis completado.");
        else if (result.status === "processing") setNotice("El análisis está en curso.");
      } else {
        await api<OwnReport>("/reports/" + id + "/archive", json("POST"));
        setNotice("Reporte archivado.");
      }
    } catch (error) { setActionError(failure(error)); }
    finally { setBusy(false); reload(); }
  }

  return <Workspace title={data?.title ?? "Detalle del reporte"} section="Reportes"
    action={own?.status === "active" && <Link className="button button-outline" href={"/app/reports/" + id + "/edit"}>Editar reporte</Link>}>
    {data ? <div className="form stack">
      {data.imageEndpoint && <Photo src={data.imageEndpoint} alt={data.title} className="detail-photo" />}
      <section className="panel stack">
        <div className="inline"><ReportTypeBadge type={data.type} /> <span className="badge">{reportStatuses[data.status]}</span></div>
        <p className="detail-text">{data.description}</p>
        <p className="muted">{categoryNames[data.category]} · {data.zoneLabel} · {civilDate(data.eventDate)}</p>
        {(data.brand || data.colors.length > 0) && <p className="muted">{[data.brand, ...data.colors].filter(Boolean).join(" · ")}</p>}
      </section>
      {own && <section className="panel stack">
        <h2>Búsqueda de coincidencias</h2><p className="muted">{processingLabels[own.processingStatus]}</p>
        {own.degradedVision && <p className="notice">El análisis usó la descripción porque la foto no pudo procesarse.</p>}
        {own.privateVerification && <p className="notice detail-text"><strong>Tu detalle privado</strong><br />{own.privateVerification}</p>}
        {autoProcessing && <p role="status" className="notice">Reporte guardado. Buscando coincidencias…</p>}
        {notice && !(own.processingStatus === "ready" && notice === "El análisis está en curso.") && <p role="status" className="notice">{notice}</p>}{actionError && <Status error={actionError} />}
        <div className="inline">
          <Link href="/app/matches" className="button button-outline">Ver coincidencias</Link>
          {own.status === "active" && own.processingStatus !== "ready" &&
            <button className="button button-outline" disabled={busy || autoProcessing} onClick={() => void action("process")}>Reintentar análisis</button>}
        </div>
        {own.status === "active" && <details className="disclosure"><summary>Opciones del reporte</summary>
          <button className="button button-danger" disabled={busy} onClick={() => void action("archive")}>Archivar reporte</button>
        </details>}
      </section>}
      {!own && <Abuse target={{ reportId: id }} />}
    </div> : <Status error={error} />}
  </Workspace>;
}

export function Abuse({ target }: { target: { reportId: string } | { conversationId: string } }) {
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError(undefined);
    try {
      await api("/abuse", json("POST", { ...target, reason: String(new FormData(form).get("reason")).trim() }));
      setStatus("Denuncia enviada para revisión.");
    } catch (error) { setError(failure(error)); }
    finally { setBusy(false); }
  }

  return <details className="panel disclosure"><summary>Denunciar</summary>
    {status ? <p role="status">{status}</p> : <form className="stack" onSubmit={submit}>
      <label className="field">Motivo de la denuncia<textarea name="reason" minLength={10} maxLength={500} required /></label>
      {error && <Status error={error} />}<button className="button button-outline" disabled={busy}>Enviar denuncia</button>
    </form>}
  </details>;
}
