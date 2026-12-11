import { afterEach, describe, expect, it, vi } from "vitest";
import { documentReport, localCivilDate, reportSchema } from "@/lib/validation/report";

const report = {
  type: "lost",
  category: "electronics",
  title: "Audífonos negros",
  description: "Audífonos inalámbricos negros de diadema con estuche.",
  colors: [" Negro ", "negro", "GRIS"],
  eventDate: "2026-12-09",
  zoneLabel: "Biblioteca del campus",
  approximateLocation: { lat: 13.70362, lng: -89.21925 },
  photoConsent: false,
};

afterEach(() => vi.useRealTimers());

describe("valida el reporte antes de persistirlo", () => {
  it("normaliza los colores y redondea las coordenadas antes de guardarlas", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-10T20:00:00Z"));
    const parsed = reportSchema.parse(report);
    expect(parsed.colors).toEqual(["negro", "gris"]);
    expect(parsed.approximateLocation).toEqual({ lat: 13.7, lng: -89.22 });
  });

  it("usa la fecha civil de El Salvador cuando ya cambió el día UTC", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-10T01:00:00Z"));
    expect(localCivilDate()).toBe("2026-12-09");
    expect(reportSchema.safeParse(report).success).toBe(true);
    expect(reportSchema.safeParse({ ...report, eventDate: "2026-12-10" }).success).toBe(false);
  });

  it.each(["Escríbeme a persona@example.com", "Mi WhatsApp es 12345678", "El número de serie es público. Serie: 9876543"])(
    "rechaza contactos e identificadores públicos", (description) => {
      vi.useFakeTimers().setSystemTime(new Date("2026-12-10T20:00:00Z"));
      expect(reportSchema.safeParse({ ...report, description }).success).toBe(false);
    },
  );

  it("mantiene genéricos los datos públicos de documentos", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-10T20:00:00Z"));
    const document = { ...report, category: "documents", colors: [], title: "Documento perdido" };
    expect(reportSchema.parse(document).description).toBe(documentReport.lost.description);
    expect(reportSchema.safeParse({ ...document, photoConsent: true }).success).toBe(false);
    expect(reportSchema.safeParse({ ...document, privateVerification: "Identificación" }).success).toBe(false);
  });
});
