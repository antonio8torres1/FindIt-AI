import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "FindIt AI · Objetos perdidos y encontrados", template: "%s · FindIt AI" },
  description: "Publica objetos perdidos o encontrados y recibe posibles coincidencias en tu comunidad.",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-SV">
      <body>
        <a className="skip-link" href="#contenido">Ir al contenido</a>
        {children}
      </body>
    </html>
  );
}
