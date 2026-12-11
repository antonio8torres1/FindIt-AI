"use client";

import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, Box, CircleHelp, Compass,
  Crosshair, FolderOpen, LayoutGrid, MapPin, Plus, ScanLine, Settings, Sparkles,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { reportLink } from "@/lib/ui/report-link";

const memberLinks = [
  { href: "/app", title: "Mi espacio", icon: LayoutGrid },
  { href: "/app/explore", title: "Explorar objetos", icon: Compass },
  { href: "/app/matches", title: "Coincidencias", icon: Sparkles },
  { href: "/app/notifications", title: "Notificaciones", icon: Bell },
  { href: "/app/settings", title: "Configuración", icon: Settings },
];

const publicLinks = [
  { href: "/", title: "Inicio", icon: LayoutGrid },
  { href: "/#tablon", title: "Vista del tablón", icon: Compass },
  { href: "/#como-funciona", title: "Cómo funciona", icon: CircleHelp },
];

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="FindIt AI, inicio">
      <span className="brand-mark"><Crosshair size={19} strokeWidth={2.4} /></span>
      <span>FindIt<span className="brand-ai"> AI</span></span>
    </Link>
  );
}

export function Shell({ children, member = false, demo = false }: {
  children: ReactNode;
  member?: boolean;
  demo?: boolean;
}) {
  const path = usePathname();
  const links = member ? memberLinks : publicLinks;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          <Brand />
          <span className="sidebar-icon" aria-hidden="true"><ScanLine size={16} /></span>
        </div>
        <p className="sidebar-intro">Un espacio para encontrar lo que falta y devolver lo que encuentras.</p>
        <Link href={member ? "/app/reports/new" : "/login?next=/app/reports/new"} className="button button-outline sidebar-action">
          <Plus size={16} /> Publicar reporte <ArrowUpRight size={14} className="push-right" />
        </Link>
        <nav aria-label="Navegación principal" className="sidebar-nav">
          <div className="nav-group">
            <p className="nav-label"><FolderOpen size={13} /> {member ? "Tu espacio" : "Comunidad"}</p>
            <div className="nav-tree">
              {links.map(({ href, title, icon: Icon }) => {
                const active = path === href || (href !== "/app" && href !== "/" && path.startsWith(href + "/"));
                return <Link key={href} href={href} className="nav-link" aria-current={active ? "page" : undefined}>
                  <Icon size={16} strokeWidth={1.65} /><span>{title}</span>
                </Link>;
              })}
            </div>
          </div>
          <div className="nav-group">
            <p className="nav-label"><Box size={13} /> Reportes</p>
            <div className="nav-tree">
              <Link className="nav-link" href={reportLink("lost", member)}><ArrowUpRight size={16} /> Perdí algo</Link>
              <Link className="nav-link" href={reportLink("found", member)}><ArrowDownLeft size={16} /> Encontré algo</Link>
            </div>
          </div>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-grid" aria-hidden="true" />
          <div className="sidebar-location"><MapPin size={14} /> El Salvador</div>
          {!member && <Link href="/login" className="nav-link sidebar-signin">Iniciar sesión <ArrowRight size={14} /></Link>}
          {member && <span className="sidebar-location"><span className="status-dot" /> Sesión activa</span>}
        </div>
      </aside>
      <div className="shell-body">
        <header className="mobile-top">
          <Brand />
          {member ? <Link href="/app/reports/new" className="button button-outline button-small"><Plus size={16} /> Publicar</Link> :
            <Link href="/login" className="button button-outline button-small">Iniciar sesión <ArrowRight size={14} /></Link>}
        </header>
        <main id="contenido" className="main-content">
          {demo && <div className="demo-banner"><Sparkles size={16} /> Modo demo · Similitud simulada con texto local</div>}
          {children}
        </main>
        <nav aria-label="Navegación móvil" className="mobile-nav">
          {links.slice(0, 4).map(({ href, title, icon: Icon }) =>
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
              <Icon size={19} /><span>{title}</span>
            </Link>)}
          {!member && <Link href="/register"><Plus size={19} /><span>Crear cuenta</span></Link>}
          {member && <Link href="/app/settings" aria-current={path === "/app/settings" ? "page" : undefined}><Settings size={19} /><span>Ajustes</span></Link>}
        </nav>
      </div>
    </div>
  );
}

