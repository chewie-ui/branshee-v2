"use client";

import { useCallback, useEffect, useId, useState, useTransition } from "react";
import { FileText, ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { useAppLocale, useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { MAX_FILE, niceSize } from "@/lib/chat";
import { shrink } from "@/lib/shrink-image";
import { isImage, isPdfMime, MAX_TASK_FILES, TASK_ACCEPT, type TaskFile, type TaskKind } from "@/lib/task-files";
import { deleteTaskFile, listTaskFiles, uploadTaskFile } from "@/server/actions/task-files";

type T = ReturnType<typeof useT>;
const url = (id: string) => `/api/taches/fichier/${id}`;

/** Fichiers d'un collage ou d'un dépôt. Un texte copié de Word ou d'Excel vient avec son image : c'est le texte qu'on veut. */
export const filesIn = (d: DataTransfer | null) => (d?.getData("text/plain") ? [] : [...(d?.files ?? [])]);

/** Envoie les fichiers un par un, photos réduites. Renvoie le premier refus, sinon null. */
export async function sendFiles(kind: TaskKind, task: string, files: File[], t: T): Promise<string | null> {
  let bad: string | null = null;
  for (const f of files) {
    const blob = await shrink(f);
    const name = blob === f || blob.type === f.type ? f.name : `${f.name.replace(/\.[^.]+$/, "")}.jpg`;
    let error: string | null = null;
    if (blob.size > MAX_FILE) error = t("Ce fichier est trop lourd : 8 Mo maximum.");
    else {
      const form = new FormData();
      form.set("kind", kind);
      form.set("task", task);
      form.set("file", blob, name || "fichier");
      const r = await uploadTaskFile(form).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      if (!r.ok) error = t(r.error);
    }
    if (error) bad ??= `« ${f.name} » : ${error}`;
  }
  return bad;
}

/** Bouton qui ouvre le choix de fichiers (appareil photo et photothèque compris sur téléphone). */
export function FileButton({ onFiles, className, children, disabled }: { onFiles: (f: File[]) => void; className?: string; children: React.ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <span className="relative inline-flex">
      <input id={id} type="file" multiple accept={TASK_ACCEPT} disabled={disabled} className="peer sr-only" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
      <label htmlFor={id} className={cn("cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:pointer-events-none peer-disabled:opacity-60", className)}>{children}</label>
    </span>
  );
}

const Kind = ({ mime, className }: { mime: string; className?: string }) => (isImage(mime) ? <ImageIcon className={className} aria-hidden="true" /> : <FileText className={className} aria-hidden="true" />);

/** Fichiers choisis pour une tâche pas encore enregistrée. */
export function DraftFiles({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  const t = useT();
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t("Fichiers à joindre")}>
      {files.map((f, i) => (
        <li key={`${f.name}-${f.size}-${i}`} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-surface-muted pl-3 text-sm">
          <Kind mime={f.type} className="size-4 shrink-0 text-muted" />
          <span className="min-w-0 py-1.5 wrap-anywhere">{f.name}</span>
          <button type="button" onClick={() => onRemove(i)} aria-label={t("Retirer « {name} »", { name: f.name })} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-4" aria-hidden="true" /></button>
        </li>
      ))}
    </ul>
  );
}

/** Les fichiers d'une tâche : images en aperçu, documents par leur nom. Se remplit aussi en glissant ou en collant. */
export function TaskFiles({ kind, taskId, onChange }: { kind: TaskKind; taskId: string; onChange?: () => void }) {
  const t = useT();
  const locale = useAppLocale();
  const title = useId();
  const [files, setFiles] = useState<TaskFile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(0);
  const [over, setOver] = useState(false);
  const [gone, setGone] = useState<TaskFile | null>(null);
  const [pending, start] = useTransition();
  const load = useCallback(async () => {
    const r = await listTaskFiles(kind, taskId).catch(() => null);
    if (r?.ok) setFiles(r.files); else { setFiles((x) => x ?? []); setErr(t(r ? r.error : "Les fichiers ne s'affichent pas. Vérifiez votre connexion.")); }
  }, [kind, taskId, t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture au montage du panneau
  useEffect(() => { void load(); }, [load]);
  const add = useCallback(async (list: File[]) => {
    if (!list.length) return;
    setErr(null);
    setSending((n) => n + list.length);
    const bad = await sendFiles(kind, taskId, list, t);
    setSending((n) => n - list.length);
    await load();
    if (bad) setErr(bad);
    onChange?.();
  }, [kind, taskId, t, load, onChange]);
  // Coller une capture d'écran n'importe où dans le panneau l'ajoute à la tâche.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = filesIn(e.clipboardData); if (f.length) { e.preventDefault(); void add(f); } };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [add]);
  const images = (files ?? []).filter((f) => isImage(f.mime)), docs = (files ?? []).filter((f) => !isImage(f.mime));
  const remove = (f: TaskFile, className: string) => f.canDelete ? <button type="button" onClick={() => setGone(f)} aria-label={t("Supprimer « {name} »", { name: f.name })} className={cn("flex items-center justify-center focus-visible:outline-2 focus-visible:outline-accent", className)}><X className="size-4" aria-hidden="true" /></button> : null;
  return (
    <section
      aria-labelledby={title}
      className={cn("space-y-2 rounded-xl", over && "outline-2 outline-offset-4 outline-accent")}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { setOver(false); const f = filesIn(e.dataTransfer); if (f.length) { e.preventDefault(); void add(f); } }}
    >
      <h3 id={title} className="text-sm font-semibold">{t("Fichiers")}</h3>
      {images.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {images.map((f) => (
            <li key={f.id} className="relative">
              <a href={url(f.id)} target="_blank" rel="noopener" title={f.name} className="block overflow-hidden rounded-xl border border-border bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé, déchiffré à la volée */}
                <img src={url(f.id)} alt={f.name} loading="lazy" className="aspect-square w-full object-cover transition-transform hover:scale-105" />
              </a>
              {remove(f, "absolute top-1 right-1 size-8 rounded-full bg-black/60 text-white after:absolute after:-inset-1.5 hover:bg-black/80")}
            </li>
          ))}
        </ul>
      ) : null}
      {docs.length ? (
        <ul className="space-y-1">
          {docs.map((f) => (
            <li key={f.id} className="flex items-center rounded-xl bg-surface-muted">
              <a href={url(f.id)} {...(isPdfMime(f.mime) ? { target: "_blank", rel: "noopener" } : { download: f.name })} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-sm hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                <FileText className="size-5 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">{f.name}</span>
                <span className="shrink-0 text-xs text-muted tabular-nums">{niceSize(f.size, locale)}</span>
              </a>
              {remove(f, "size-11 shrink-0 rounded-xl text-muted hover:text-danger")}
            </li>
          ))}
        </ul>
      ) : null}
      {(files?.length ?? 0) < MAX_TASK_FILES ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <FileButton onFiles={(f) => void add(f)} disabled={!!sending} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-muted">
            {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Paperclip className="size-4" aria-hidden="true" />}{sending ? t("Envoi en cours…") : t("Ajouter un fichier")}
          </FileButton>
          <span className="text-sm text-muted max-sm:hidden">{t("ou collez une image")}</span>
        </div>
      ) : null}
      {err ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{err}</p> : null}
      <ConfirmDialog open={!!gone} title={t("Supprimer ce fichier ?")} confirmLabel={t("Supprimer")} danger loading={pending} onCancel={() => setGone(null)} onConfirm={() => gone && start(async () => { const r = await deleteTaskFile(gone.id).catch(() => ({ ok: false as const, error: "Suppression impossible." })); setGone(null); setErr(r.ok ? null : t(r.error)); await load(); onChange?.(); })}>
        {gone?.name}
      </ConfirmDialog>
    </section>
  );
}

/** Trombone et nombre de fichiers, dans une liste. */
export const FilesChip = ({ n }: { n?: number }) => { const t = useT(); return n ? <span className="inline-flex items-center gap-1 tabular-nums"><Paperclip className="size-3.5" aria-label={t("Fichiers")} />{n}</span> : null; };
