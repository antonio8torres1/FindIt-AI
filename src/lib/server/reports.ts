import "server-only";

import sharp from "sharp";
import { z } from "zod";
import { categories, reportTypes, type OwnReport, type ReportCard, type ReportInput, type ProcessingStatus } from "@/types/contracts";
import { reportSchema } from "@/lib/validation/report";
import { HttpError, page, pagination, privateHeaders, readBounded, requireContentType, required, result, unwrap, type Context } from "./http";

export const reportCardFields = "id,type,category,title,description,colors,brand,event_date,zone_label,status,created_at,photo_path,photo_consent,owner_id";
const reportOwnFields = `${reportCardFields},private_verification,zone_lat,zone_lng,revision`;
const analysesFields = "report_id,status,error_code,attributes->>vision_status";
const maxPhotoBytes = 5 * 1024 * 1024;
const bucket = "report-images";
const photoFormats: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };

export type ReportRow = {
  id: string;
  type: ReportCard["type"];
  category: ReportCard["category"];
  title: string;
  description: string;
  colors: string[];
  brand: string | null;
  event_date: string;
  zone_label: string;
  status: ReportCard["status"];
  created_at: string;
  owner_id: string;
  photo_path: string | null;
  photo_consent: boolean;
};

type OwnRow = ReportRow & {
  private_verification: string | null;
  zone_lat: number | null;
  zone_lng: number | null;
  revision: number;
};

type AnalysisRow = {
  report_id: string;
  status: ProcessingStatus;
  error_code: string | null;
  vision_status: string | null;
};

export function reportCard(row: ReportRow, viewer: string): ReportCard {
  const isVisible = row.owner_id === viewer || (row.status === "active" && row.photo_consent);
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    description: row.description,
    colors: row.colors,
    brand: row.brand,
    eventDate: row.event_date,
    zoneLabel: row.zone_label,
    status: row.status,
    imageEndpoint: row.photo_path && isVisible ? `/api/reports/${row.id}/image` : null,
    createdAt: row.created_at,
  };
}

function ownReport(row: OwnRow, analysis?: AnalysisRow | null): OwnReport {
  return {
    ...reportCard(row, row.owner_id),
    privateVerification: row.private_verification,
    approximateLocation: row.zone_lat != null && row.zone_lng != null ? { lat: row.zone_lat, lng: row.zone_lng } : null,
    processingStatus: analysis?.status ?? "pending",
    processingErrorCode: analysis?.error_code ?? null,
    degradedVision: analysis?.vision_status === "degraded",
    photoConsent: row.photo_consent,
    revision: row.revision,
  };
}

async function getOwnReport({ db, actor }: Context, row: OwnRow) {
  if (row.owner_id !== actor.id) throw new HttpError(404);
  const analysis = unwrap(await db.from("report_analysis").select(analysesFields).eq("report_id", row.id).maybeSingle()) as AnalysisRow | null;
  return ownReport(row, analysis);
}

export async function getReport(context: Context, id: string) {
  const { db, actor } = context;
  const own = unwrap(await db.from("reports").select(reportOwnFields).eq("id", id).eq("owner_id", actor.id).maybeSingle()) as OwnRow | null;
  if (own) return result(await getOwnReport(context, own));

  const visible = required(unwrap(await db.from("reports").select(reportCardFields).eq("id", id).eq("status", "active").maybeSingle())) as ReportRow;
  return result(reportCard(visible, actor.id));
}

export async function listReports({ db, actor }: Context, url: URL, mine: boolean) {
  const { limit, position } = pagination(url);
  if (mine) {
    let query = db.from("reports").select(reportOwnFields).eq("owner_id", actor.id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
    if (position) query = query.or(position);
    const rows = unwrap(await query) as OwnRow[];
    if (rows.length === 0) return result({ items: [], nextCursor: null });
    const analyses = unwrap(await db.from("report_analysis").select(analysesFields).in("report_id", rows.map((row) => row.id))) as AnalysisRow[];
    const byId = new Map(analyses.map((analysis) => [analysis.report_id, analysis]));
    return result(page(rows, limit, (row) => ownReport(row, byId.get(row.id))));
  }

  const type = z.enum(reportTypes).optional().parse(url.searchParams.get("type") ?? undefined);
  const category = z.enum(categories).optional().parse(url.searchParams.get("category") ?? undefined);
  const zone = z.string().trim().max(70).optional().parse(url.searchParams.get("zone") ?? undefined);
  const search = z.string().trim().max(100).optional().parse(url.searchParams.get("q") ?? undefined);
  let query = db.from("reports").select(`${reportCardFields},hidden:abuse_reports()`).eq("status", "active")
    .eq("hidden.reporter_id", actor.id).is("hidden", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (type) query = query.eq("type", type);
  if (category) query = query.eq("category", category);
  if (zone) query = query.eq("zone_label", zone);
  if (position) query = query.or(position);
  if (search) {
    // Plain FTS uses PostgreSQL plainto_tsquery, which interprets punctuation as input text.
    query = query.textSearch("search_document", search, { config: "simple", type: "plain" });
  }
  const rows = unwrap(await query) as ReportRow[];
  return result(page(rows, limit, (row) => reportCard(row, actor.id)));
}

async function readReportForm(request: Request) {
  const type = requireContentType(request, "multipart/form-data");
  const body = await readBounded(request, maxPhotoBytes + 16 * 1024);
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": type } }).formData();
  } catch {
    throw new HttpError(400);
  }
  const report = form.get("report");
  if (typeof report !== "string" || report.length > 8 * 1024 || form.getAll("report").length !== 1) throw new HttpError(400);
  let payload: unknown;
  try {
    payload = JSON.parse(report);
  } catch {
    throw new HttpError(400);
  }
  const parsed = reportSchema.safeParse(payload);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.find((issue) => issue.code === "custom" && !issue.path.length)?.message);
  }
  const photo = form.get("photo");
  if (typeof photo === "string" || form.getAll("photo").length > 1) throw new HttpError(400);
  const removeValue = z.enum(["false", "true"]).nullable().parse(form.get("removePhoto"));
  const removePhoto = removeValue === "true";
  if (photo && (!parsed.data.photoConsent || removePhoto || parsed.data.category === "documents")) {
    throw new HttpError(400, "Confirma el consentimiento y revisa la foto seleccionada.");
  }
  return { report: parsed.data, photo, removePhoto, expectedRevision: form.get("expectedRevision") };
}

async function sanitizePhoto(photo: File) {
  if (photo.size > maxPhotoBytes) throw new HttpError(413);
  const format = photoFormats[photo.type];
  if (!format || !photo.size) throw new HttpError(400, "Selecciona una imagen JPEG, PNG o WebP válida.");
  try {
    const image = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 24_000_000, failOn: "error" });
    const meta = await image.metadata();
    if (meta.format !== format || (meta.pages ?? 1) > 1 || meta.width > 8000 || meta.height > 8000) {
      throw new Error("Unsupported image format");
    }
    return await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer();
  } catch {
    throw new HttpError(400, "La imagen no se pudo leer o excede las dimensiones permitidas.");
  }
}

async function uploadPhoto({ db, actor }: Context, id: string, photo: File) {
  const buffer = await sanitizePhoto(photo);
  const path = `${actor.id}/${id}/${crypto.randomUUID()}.webp`;
  const { error } = await db.storage.from(bucket).upload(path, buffer, {
    contentType: "image/webp", cacheControl: "0", upsert: false,
  });
  if (error) throw new HttpError(503, "No se pudo guardar la foto. Vuelve a intentarlo.");
  return path;
}

async function removeStoredPhoto(context: Context, path: string) {
  try {
    const { error } = await context.db.storage.from(bucket).remove([path]);
    if (error) throw error;
  } catch {
    console.error(JSON.stringify({ action: "remove_report_photo", code: "STORAGE_CLEANUP_FAILED" }));
  }
}

async function cleanAfterWriteFailure(context: Context, reportId: string, newPath: string) {
  // A response can be lost after commit. Preserve a file whenever the DB state cannot be verified.
  try {
    const { data, error } = await context.db.from("reports").select("photo_path").eq("id", reportId).maybeSingle();
    if (error) throw error;
    if (data?.photo_path !== newPath) await removeStoredPhoto(context, newPath);
  } catch {
    console.error(JSON.stringify({ action: "verify_report_photo", code: "STORAGE_CLEANUP_FAILED" }));
  }
}

export async function createReport(context: Context, request: Request) {
  const { report, photo } = await readReportForm(request);
  if (report.photoConsent !== Boolean(photo)) throw new HttpError(400, "Selecciona una foto para autorizar su uso.");
  const id = crypto.randomUUID();
  const path = photo ? await uploadPhoto(context, id, photo) : null;
  const { db, actor } = context;
  const mutation = await db.rpc("create_report", { p_actor_id: actor.id, p_payload: { ...report, id }, p_photo_path: path });
  if (mutation.error && path) await cleanAfterWriteFailure(context, id, path);
  return result(ownReport(unwrap(mutation) as OwnRow), 201);
}

export async function editReport(context: Context, request: Request, id: string) {
  const { db, actor } = context;
  const { report, photo, removePhoto, expectedRevision } = await readReportForm(request);
  const revision = z.coerce.number().int().positive().parse(expectedRevision);
  const previous = required(unwrap(await db.from("reports").select(reportOwnFields).eq("id", id).eq("owner_id", actor.id).maybeSingle())) as OwnRow;
  if (previous.revision !== revision || previous.status !== "active") throw new HttpError(409);
  const newPath = photo ? await uploadPhoto(context, id, photo) : null;
  const path = newPath ?? (removePhoto || !report.photoConsent ? null : previous.photo_path);
  if (report.photoConsent !== Boolean(path)) throw new HttpError(400, "Selecciona una foto para autorizar su uso.");
  const payload: ReportInput = report;
  const mutation = await db.rpc("edit_report", {
    p_actor_id: actor.id, p_report_id: id, p_expected_revision: revision, p_payload: payload, p_photo_path: path,
  });
  if (mutation.error && newPath) await cleanAfterWriteFailure(context, id, newPath);
  const row = unwrap(mutation) as OwnRow;
  if (previous.photo_path && previous.photo_path !== path) await removeStoredPhoto(context, previous.photo_path);
  return result(ownReport(row));
}

export async function archiveReport(context: Context, id: string) {
  const row = unwrap(await context.db.rpc("archive_report", { p_actor_id: context.actor.id, p_report_id: id })) as OwnRow;
  return result(await getOwnReport(context, row));
}

export async function getReportImage({ db, actor }: Context, id: string) {
  type PhotoReport = Pick<ReportRow, "photo_path" | "photo_consent" | "status" | "owner_id">;
  const report = required(unwrap<PhotoReport | null>(await db.from("reports")
    .select("photo_path,photo_consent,status,owner_id").eq("id", id).maybeSingle()));
  if (!report.photo_path || (report.owner_id !== actor.id && (report.status !== "active" || !report.photo_consent))) {
    throw new HttpError(404);
  }
  const { data, error } = await db.storage.from(bucket).createSignedUrl(report.photo_path, 60);
  if (error || !data) throw new HttpError(404);
  return new Response(null, {
    status: 302, headers: { ...privateHeaders(), Location: data.signedUrl, "Referrer-Policy": "no-referrer" },
  });
}
