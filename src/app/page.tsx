import { ArrowDownLeft, ArrowDownRight, ArrowRight, ArrowUpRight, AudioLines, Backpack, Box, Crosshair, KeyRound, MapPin, MessagesSquare, Plus, Radar, Sparkles } from "lucide-react";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { reportLink } from "@/lib/ui/report-link";

const examples = [
  { title: "Audífonos inalámbricos", zone: "Biblioteca del campus", state: "Perdido", image: "headphones", icon: AudioLines },
  { title: "Llaves con llavero naranja", zone: "Cafetería", state: "Encontrado", image: "keys", icon: KeyRound },
  { title: "Mochila de lona beige", zone: "Edificio de aulas", state: "Perdido", image: "backpack", icon: Backpack },
];

const steps = [
  { title: "Publica un objeto", info: "Describe el objeto, indica la zona aproximada y añade una foto si quieres.", icon: Box },
  { title: "Recibe una coincidencia", info: "FindIt compara descripciones, rasgos visibles, fechas y zonas para sugerir posibles coincidencias.", icon: Radar },
  { title: "Coordina la devolución", info: "Si ambos aceptan la coincidencia, pueden hablar en privado y confirmar la entrega.", icon: MessagesSquare },
];

export default function Home() {
  return (
    <Shell demo={process.env.AI_MODE === "demo"}>
      <div className="landing">
        <header className="topbar">
          <div className="breadcrumb"><Crosshair size={15} /> FindIt AI <span>/</span> Inicio</div>
          <Link href="/login" className="text-link">Iniciar sesión <ArrowUpRight size={15} /></Link>
        </header>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-image" />
          <div className="hero-copy">
            <div className="eyebrow"><span className="status-dot" /> Objetos perdidos y encontrados</div>
            <h1 id="hero-title">Lo que perdiste está<br className="wide-break" /> más cerca <em>de lo que crees.</em></h1>
            <p>Publica un objeto perdido o encontrado. FindIt AI te avisa si aparece una posible coincidencia en tu comunidad.</p>
            <div className="hero-actions">
              <Link href={reportLink("lost")} className="button button-primary"><Plus size={19} /> Perdí algo</Link>
              <Link href={reportLink("found")} className="button button-outline"><ArrowDownLeft size={19} /> Encontré algo</Link>
            </div>
          </div>
          <Link href="#tablon" aria-label="Ir al tablón" className="hero-jump"><ArrowDownRight size={23} /></Link>
        </section>
        <div className="landing-sections">
          <section id="tablon" className="board" aria-labelledby="board-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow subtle"><Box size={14} /> Ejemplos de reportes</p>
                <h2 id="board-title">El tablón</h2>
              </div>
              <Link href="/login?next=/app/explore" className="text-link">Explorar objetos <ArrowRight size={17} /></Link>
            </div>
            <div className="preview-grid">
              {examples.map(({ title, zone, state, image, icon: Icon }) =>
                <article className="preview-card" key={title}>
                  <div className={"preview-photo preview-" + image}>
                    <Icon className="preview-fallback" size={42} strokeWidth={1.1} aria-hidden="true" />
                    <div className="preview-image" />
                    <span className={"badge " + (state === "Perdido" ? "badge-lost" : "badge-found")}><span />{state}</span>
                  </div>
                  <div className="preview-caption"><h3>{title}</h3><p><MapPin size={14} /> {zone}</p></div>
                </article>)}
            </div>
          </section>
          <section id="como-funciona" className="how" aria-labelledby="how-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow subtle"><Sparkles size={14} /> De la búsqueda a la entrega</p>
                <h2 id="how-title">Cómo funciona</h2>
              </div>
            </div>
            <div className="steps">
              {steps.map(({ title, info, icon: Icon }) => <article className="step" key={title}>
                <Icon size={22} /><h3>{title}</h3><p>{info}</p>
              </article>)}
            </div>
          </section>
          <footer className="footer"><span><Crosshair size={15} /> FindIt AI</span><Link href="/register" className="text-link">Crear una cuenta <ArrowUpRight size={15} /></Link></footer>
        </div>
      </div>
    </Shell>
  );
}
