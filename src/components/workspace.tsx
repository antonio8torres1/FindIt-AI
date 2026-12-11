import { AlertCircle, Archive, AudioLines, Backpack, Box, ChevronRight, FileText, Gem, KeyRound, MapPin, Shirt, Wallet } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Category, Notification, ReportCard, ReportStatus } from "@/types/contracts";

export const categoryNames: Record<Category, string> = {
  electronics: "Electrónica", keys: "Llaves", bags: "Bolsos y mochilas", wallets: "Carteras",
  clothing: "Ropa", accessories: "Accesorios", documents: "Documentos", other: "Otros",
};
const categoryIcons = {
  electronics: AudioLines, keys: KeyRound, bags: Backpack, wallets: Wallet,
  clothing: Shirt, accessories: Gem, documents: FileText, other: Box,
};

export const reportStatuses: Record<ReportStatus, string> = {
  active: "Activo", recovered: "Recuperado", archived: "Archivado",
};

export function civilDate(date: string) {
  return new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
}

export function dateTime(date: string) {
  return new Intl.DateTimeFormat("es-SV", { dateStyle: "short", timeStyle: "short", timeZone: "America/El_Salvador" }).format(new Date(date));
}

export function Workspace({ children, title, subtitle, action, section = "Tu espacio" }: {
  children: ReactNode; title: string; subtitle?: string; action?: ReactNode; section?: string;
}) {
  return <div className="workspace">
    <div className="eyebrow subtle"><ChevronRight size={14} /> {section}</div>
    <header className="page-heading">
      <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {action}
    </header>
    {children}
  </div>;
}

export function Status({ children, error }: { children?: ReactNode; error?: string }) {
  if (error) return <p className="alert" role="alert"><AlertCircle size={17} /> {error}</p>;
  return <p className="loading" role="status">{children ?? "Cargando…"}</p>;
}

export function Empty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="panel empty"><Archive size={22} /><h2>{title}</h2>{description && <p>{description}</p>}{action}</div>;
}

export function ReportTypeBadge({ type }: { type: ReportCard["type"] }) {
  return <span className={"badge " + (type === "lost" ? "badge-lost" : "badge-found")}><span />{type === "lost" ? "Perdido" : "Encontrado"}</span>;
}

export function ReportThumbnail({ report }: { report: ReportCard }) {
  const Icon = categoryIcons[report.category];
  return <div className="card-photo">
    <Icon size={36} strokeWidth={1.25} aria-hidden="true" />
    {report.imageEndpoint && <Photo src={report.imageEndpoint} alt={report.title} />}
    <ReportTypeBadge type={report.type} />
  </div>;
}

export function Photo({ src, alt, className }: { src: string; alt: string; className?: string }) {
  // Signed photo endpoints require the viewer's cookies and cannot go through the image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" />;
}

export function ReportTile({ item }: { item: ReportCard }) {
  return <Link href={"/app/reports/" + item.id} className="report-card">
    <ReportThumbnail report={item} />
    <div className="card-copy"><h3>{item.title}</h3><p><MapPin size={14} /> {item.zoneLabel}</p>
      <small>{civilDate(item.eventDate)} · {reportStatuses[item.status]}</small></div>
  </Link>;
}

export const notificationLabels: Record<Notification["type"], string> = {
  match_suggested: "Nueva coincidencia sugerida",
  match_connected: "Coincidencia aceptada por ambos",
  message: "Nuevo mensaje",
  recovery_requested: "Solicitud de confirmación de entrega",
  recovered: "Objeto recuperado",
};

export function notificationLink(item: Notification) {
  return (item.type === "message" ? "/app/chat/" : "/app/matches/") + item.entityId;
}
