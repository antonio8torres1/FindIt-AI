import { z } from "zod";
import { categories, reportTypes } from "@/types/contracts";

const contactOrIdentifier = /(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:\+?\d[ -]?){7,}\d\b|\b(?:serie|serial|dui|pasaporte|teléfono|whatsapp)\s*(?:n[uú]m(?:ero)?\.?\s*)?[:#]?\s*[\p{L}-]*\d)/iu;

export const documentReport = {
  lost: { title: "Documento perdido", description: "Se reporta la pérdida de un documento." },
  found: { title: "Documento encontrado", description: "Se reporta el hallazgo de un documento." },
} as const;

export function localCivilDate() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/El_Salvador", year: "numeric", month: "2-digit", day: "2-digit",
  });
  return formatter.format(new Date());
}

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || undefined);

export const reportSchema = z.strictObject({
  type: z.enum(reportTypes),
  category: z.enum(categories),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(1000),
  colors: z.array(z.string().trim().min(1).max(24)).max(5).transform((colors) => [...new Set(colors.map((color) => color.toLocaleLowerCase("es-SV")))]),
  brand: optionalText(80),
  eventDate: z.iso.date().refine((value) => value <= localCivilDate()),
  zoneLabel: z.string().trim().min(2).max(70).regex(/^[\p{L}][\p{L}\p{M} .,’'()-]+$/u),
  approximateLocation: z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional()
    .transform((point) => point && { lat: Number(point.lat.toFixed(2)), lng: Number(point.lng.toFixed(2)) }),
  privateVerification: optionalText(500),
  photoConsent: z.boolean(),
}).superRefine((report, ctx) => {
  const fields = [report.title, report.description, report.brand ?? "", ...report.colors];
  if (fields.some((value) => contactOrIdentifier.test(value.normalize("NFKC")))) {
    ctx.addIssue({ code: "custom", message: "Retira los datos de contacto o números de identificación." });
  }

  if (report.category === "documents" && (
    report.photoConsent || report.brand || report.colors.length > 0 || report.privateVerification
    || !/^documento (?:perdido|encontrado)$/iu.test(report.title)
  )) {
    ctx.addIssue({ code: "custom", message: "Publica el documento sin foto, identificación ni datos privados." });
  }
}).transform((report) => report.category === "documents"
  ? { ...report, ...documentReport[report.type] }
  : report);
