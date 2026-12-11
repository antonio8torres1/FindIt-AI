"use client";

import { ArrowLeft, ArrowRight, Camera, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, failure, useData } from "@/lib/ui/api";
import { documentReport, localCivilDate, reportSchema } from "@/lib/validation/report";
import { categories, type Category, type OwnReport, type ReportCard, type ReportInput, type ReportType } from "@/types/contracts";
import { categoryNames, Photo, Status, Workspace } from "./workspace";

const steps = ["Tipo", "Datos", "Lugar y foto", "Revisión"];
const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const zones = ["Biblioteca del campus", "Cafetería", "Edificio de aulas", "Recepción del campus", "Parqueo del campus"];

async function preparePhoto(photo: File) {
  if (photo.size > 5 * 1024 * 1024) throw new Error("Selecciona una foto de hasta 5 MB.");
  if (!photoTypes.includes(photo.type)) throw new Error("Selecciona una foto JPEG, PNG o WebP.");
  if (photo.size <= 4_000_000) return photo;

  const bitmap = await createImageBitmap(photo);
  try {
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("La foto no pudo reducirse. Selecciona una foto más pequeña.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", .83));
    if (!blob || blob.type !== "image/webp" || blob.size > 4_000_000) throw new Error("Selecciona una foto de menor tamaño.");
    return new File([blob], "reporte.webp", { type: blob.type });
  } finally { bitmap.close(); }
}

export function EditReport({ id }: { id: string }) {
  const { data, error } = useData<OwnReport | ReportCard>("/reports/" + id);
  if (!data) return <Workspace title="Editar reporte"><Status error={error} /></Workspace>;
  if (!("revision" in data) || data.status !== "active") return <Workspace title="Editar reporte"><Status error="Este reporte no se puede editar." /></Workspace>;
  return <ReportForm key={data.revision} initialType={data.type} original={data} />;
}

export function ReportForm({ initialType, original }: { initialType?: ReportType; original?: OwnReport }) {
  const router = useRouter();
  const [step, setStep] = useState(initialType ? 1 : 0);
  const [type, setType] = useState<ReportType>(initialType ?? "lost");
  const [category, setCategory] = useState<Category>(original?.category ?? "electronics");
  const [title, setTitle] = useState(original?.title ?? "");
  const [description, setDescription] = useState(original?.description ?? "");
  const [colors, setColors] = useState(original?.colors.join(", ") ?? "");
  const [brand, setBrand] = useState(original?.brand ?? "");
  const [privateVerification, setPrivateVerification] = useState(original?.privateVerification ?? "");
  const [eventDate, setEventDate] = useState(original?.eventDate ?? localCivilDate());
  const [zoneLabel, setZoneLabel] = useState(original?.zoneLabel ?? "");
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [photoConsent, setPhotoConsent] = useState(original?.photoConsent ?? false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const documents = category === "documents";

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function move(next: number) { setError(undefined); setStep(next); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    if (step < steps.length - 1) {
      move(step + 1);
      return;
    }
    const removed = documents || removePhoto || (!photoConsent && Boolean(original?.imageEndpoint));
    const details = documents ? documentReport[type] : { title, description };
    const payload: ReportInput = {
      type, ...details, category,
      colors: documents ? [] : colors.split(",").map((color) => color.trim()).filter(Boolean),
      brand: documents ? undefined : brand.trim() || undefined,
      privateVerification: documents ? undefined : privateVerification.trim() || undefined,
      eventDate, zoneLabel: zoneLabel.trim(),
      approximateLocation: original && zoneLabel.trim() === original.zoneLabel ? original.approximateLocation ?? undefined : undefined,
      photoConsent: !removed && photoConsent,
    };
    const validation = reportSchema.safeParse(payload);
    if (!validation.success) {
      setError(validation.error.issues.find((issue) => issue.code === "custom")?.message ??
        "Revisa los datos, la fecha y la zona. Puedes registrar hasta cinco colores de 24 caracteres cada uno.");
      return;
    }

    setBusy(true);
    try {
      const form = new FormData();
      form.set("report", JSON.stringify(validation.data));
      if (photo && !removed) form.set("photo", await preparePhoto(photo));
      if (original) {
        form.set("expectedRevision", String(original.revision));
        if (removed) form.set("removePhoto", "true");
      }
      const report = await api<OwnReport>(original ? "/reports/" + original.id : "/reports", {
        method: original ? "PATCH" : "POST", body: form,
      });
      router.push("/app/reports/" + report.id + "?analizar=1");
    } catch (error) {
      setError(failure(error));
      setBusy(false);
    }
  }

  return <Workspace title={original ? "Editar reporte" : "Publicar reporte"} section="Reportes"
    action={<Link href={original ? "/app/reports/" + original.id : "/app"} className="text-link"><ArrowLeft size={16} /> Volver</Link>}>
    <form className="panel form stack" onSubmit={submit}>
      <ol className="form-steps" aria-label="Pasos del reporte">{steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined}>{label}</li>)}</ol>
      {step === 0 && <fieldset className="stack">
        <legend className="field">¿Qué quieres reportar?</legend>
        <label className="check"><input name="type" type="radio" checked={type === "lost"} onChange={() => setType("lost")} /> Perdí algo</label>
        <label className="check"><input name="type" type="radio" checked={type === "found"} onChange={() => setType("found")} /> Encontré algo</label>
      </fieldset>}
      {step === 1 && <>
        <label className="field">Categoría<select value={category} onChange={(event) => setCategory(event.target.value as Category)}>
          {categories.map((entry) => <option key={entry} value={entry}>{categoryNames[entry]}</option>)}
        </select></label>
        {documents ? <p className="notice">Los documentos se publican con una descripción genérica y sin foto.</p> : <>
          <label className="field">Título<input value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={80} required placeholder="Ej. Audífonos negros" /></label>
          <label className="field">Descripción pública<textarea value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={1000} required placeholder="Describe cómo es el objeto." /><small>Evita teléfonos, correos, direcciones y números de serie.</small></label>
          <div className="columns">
            <label className="field">Colores<input value={colors} onChange={(event) => setColors(event.target.value)} maxLength={125} placeholder="Negro, gris" /><small>Hasta cinco, separados por comas.</small></label>
            <label className="field">Marca (opcional)<input value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={80} /></label>
          </div>
          <label className="field">Detalle privado (opcional)<textarea value={privateVerification} onChange={(event) => setPrivateVerification(event.target.value)} maxLength={500} /><small>Solo tú puedes ver este detalle.</small></label>
        </>}
      </>}
      {step === 2 && <>
        <div className="columns">
          <label className="field">Fecha<input type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} max={localCivilDate()} required /></label>
          <label className="field">Zona aproximada<input value={zoneLabel} onChange={(event) => setZoneLabel(event.target.value)} list="zones" minLength={2} maxLength={70} required placeholder="Ej. Biblioteca del campus" />
            <datalist id="zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist><small>Indica un lugar general.</small></label>
        </div>
        {!documents && <>
          <label className="field"><span className="inline"><Camera size={16} /> Foto (opcional)</span>
            <input type="file" accept={photoTypes.join(",")} onChange={(event) => {
              const file = event.target.files?.[0];
              if (file && (file.size > 5 * 1024 * 1024 || !photoTypes.includes(file.type))) {
                setError("Selecciona un archivo JPEG, PNG o WebP de hasta 5 MB.");
                event.target.value = "";
                return;
              }
              setPhoto(file);
              setPreview(file ? URL.createObjectURL(file) : undefined);
              if (file) setRemovePhoto(false);
              setError(undefined);
            }} />
          </label>
          {photo && preview && <Photo className="photo-preview" src={preview} alt="Vista previa del objeto" />}
          {original?.imageEndpoint && !photo && !removePhoto && <Photo className="photo-preview" src={original.imageEndpoint} alt="Foto actual del objeto" />}
          {(photo || original?.imageEndpoint) && <>
            <label className="check"><input type="checkbox" checked={photoConsent} onChange={(event) => setPhotoConsent(event.target.checked)} required={Boolean(photo) && !removePhoto} />
              <span>Acepto mostrar la foto a miembros con sesión y enviarla al proveedor de IA si está activo.<small>Evita imágenes de rostros, documentos y datos personales.</small></span></label>
            <label className="check"><input type="checkbox" checked={removePhoto} onChange={(event) => setRemovePhoto(event.target.checked)} /> Publicar sin esta foto</label>
          </>}
        </>}
      </>}
      {step === 3 && <div className="stack">
        <h2>Revisa tu reporte</h2>
        <p><strong>{documents ? documentReport[type].title : title}</strong> · {type === "lost" ? "Perdido" : "Encontrado"}</p>
        <p className="detail-text">{documents ? documentReport[type].description : description}</p>
        <p className="muted">{zoneLabel} · {eventDate}</p>
        <p className="notice">Una vez publicado, FindIt buscará posibles coincidencias.</p>
      </div>}
      {error && <Status error={error} />}
      <div className="inline">
        {step > 0 && <button className="button button-outline" type="button" onClick={() => move(step - 1)} disabled={busy}><ArrowLeft size={17} /> Atrás</button>}
        <button className="button button-primary" type="submit" disabled={busy}>
          {step < 3 ? <><ArrowRight size={17} /> Continuar</> : original ? <><Check size={17} /> {busy ? "Guardando…" : "Guardar cambios"}</> :
            <><Plus size={17} /> {busy ? "Publicando…" : "Publicar reporte"}</>}
        </button>
      </div>
    </form>
  </Workspace>;
}
