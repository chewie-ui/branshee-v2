"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Mic, Plus, Send, Trash2, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FILE_ACCEPT, MAX_FILE, niceSize } from "@/lib/chat";
import { shrink } from "@/lib/shrink-image";
import { mmss } from "@/lib/use-wav-recorder";
import { sendMessage } from "@/server/actions/chat";
import type { ChatMessage } from "./types";
import { useVoice, voicePeaks } from "./voice";

type Pending = { key: number; blob: Blob; name: string; preview: string | null; width: number; height: number };
const FAILED = "Envoi impossible. Vérifiez votre connexion.";
let nextKey = 0;

async function upload(channel: string, blob: Blob, name: string, extra: Record<string, string>) {
  const f = new FormData();
  f.set("c", channel);
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  f.set("file", blob, name);
  try {
    const r = await fetch("/api/chat/fichier", { method: "POST", body: f });
    return ((await r.json().catch(() => null)) as { ok: boolean; error?: string } | null) ?? { ok: false, error: FAILED };
  } catch { return { ok: false, error: FAILED }; }
}

/** Barre d'écriture : texte, photos et fichiers (allégés avant l'envoi), vocal, réponse à un message. À remonter (`key`) à chaque discussion. */
export function Composer({ channel, title, reply, replyName, onCancelReply, onSent }: { channel: string; title: string; reply: ChatMessage | null; replyName: string; onCancelReply: () => void; onSent: () => Promise<void> }) {
  const t = useT();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const typed = useRef(0);
  const voice = useVoice(setError);
  const previews = useRef(new Set<string>());
  useEffect(() => { const s = previews.current; return () => s.forEach((u) => URL.revokeObjectURL(u)); }, []);
  useEffect(() => { if (reply) area.current?.focus(); }, [reply]);
  useEffect(() => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = `${Math.min(160, a.scrollHeight + 2)}px`; } }, [text, voice.state]);

  const typing = () => {
    if (Date.now() - typed.current < 2500) return;
    typed.current = Date.now();
    void fetch("/api/chat/ecrit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ c: channel }) }).catch(() => {});
  };
  const add = async (picked: File[]) => {
    setError(null);
    for (const file of picked.slice(0, 10)) {
      if (file.type.startsWith("video/")) { setError("Les vidéos sont trop lourdes pour la messagerie. Envoyez plutôt un lien."); continue; }
      const blob = await shrink(file, 1600, 0.8);
      if (blob.size > MAX_FILE) { setError("Fichier trop lourd (8 Mo maximum)."); continue; }
      const image = blob.type.startsWith("image/");
      const size = image ? await createImageBitmap(blob).then((b) => ({ width: b.width, height: b.height })).catch(() => null) : null;
      if (image && !size) { setError("Cette photo est illisible sur cet appareil. Essayez en JPG."); continue; }
      const preview = image ? URL.createObjectURL(blob) : null;
      if (preview) previews.current.add(preview);
      setFiles((f) => [...f, { key: ++nextKey, blob, name: blob !== file && blob.type === "image/jpeg" ? `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg` : file.name || "photo.jpg", preview, width: size?.width ?? 0, height: size?.height ?? 0 }].slice(0, 10));
    }
  };
  const run = async (job: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setError(await job().catch(() => FAILED));
    await onSent().catch(() => {});
    setBusy(false);
  };
  const send = () => run(async () => {
    // Un fichier par message ; la réponse porte sur le premier envoi.
    let to = reply?.id ?? "";
    for (const f of files) {
      const r = await upload(channel, f.blob, f.name, { reply: to, width: String(f.width), height: String(f.height) });
      if (!r.ok) return r.error ?? FAILED;
      to = "";
      onCancelReply();
      setFiles((x) => x.filter((y) => y.key !== f.key));
    }
    const body = text.trim();
    if (!body) return null;
    setText("");
    const r = await sendMessage(channel, body, to || null).catch(() => ({ ok: false as const, error: FAILED }));
    if (!r.ok) { setText((now) => now || body); return r.error; }
    typed.current = 0;
    onCancelReply();
    return null;
  });
  const sendVoice = () => run(async () => {
    const v = await voice.finish();
    if (!v) return "Enregistrement vide : réessayez.";
    const r = await upload(channel, v.blob, v.blob.type.includes("mp4") ? "vocal.m4a" : "vocal.webm", { voice: "1", seconds: String(v.seconds), peaks: await voicePeaks(v.blob), reply: reply?.id ?? "" });
    if (!r.ok) return r.error ?? FAILED;
    onCancelReply();
    return null;
  });
  const ready = !!text.trim() || files.length > 0;
  const round = "flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-text disabled:opacity-50";

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (ready) void send(); }}
      onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); void add(f); } }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); void add([...e.dataTransfer.files]); }}
      className="border-t border-border p-2 sm:p-3"
    >
      {reply ? (
        <div className="mb-2 flex items-start gap-2 rounded-xl bg-surface-muted py-2 pr-1 pl-3">
          <div className="min-w-0 flex-1 border-l-4 border-accent pl-3 text-sm">
            <p className="font-semibold">{t("Réponse à {nom}", { nom: replyName })}</p>
            <p className="max-h-10 overflow-hidden leading-5 break-words text-muted">{reply.file ? t(reply.file.kind === "image" ? "Photo" : reply.file.kind === "audio" ? "Message vocal" : reply.file.name) : reply.body}</p>
          </div>
          <button type="button" onClick={onCancelReply} className={round} aria-label={t("Annuler la réponse")}><X className="size-5" aria-hidden="true" /></button>
        </div>
      ) : null}
      {files.length ? (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label={t("Fichiers à envoyer")}>
          {files.map((f) => (
            <li key={f.key} className="flex max-w-full items-center gap-2 rounded-xl bg-surface-muted p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local, pas encore envoyé */}
              {f.preview ? <img src={f.preview} alt={f.name} className="size-14 rounded-lg object-cover" /> : <><FileText className="ml-1.5 size-6 shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 text-sm"><span className="block break-all">{f.name}</span><span className="text-xs text-muted">{niceSize(f.blob.size, t.locale)}</span></span></>}
              <button type="button" disabled={busy} onClick={() => setFiles((x) => x.filter((y) => y.key !== f.key))} className={round} aria-label={t("Retirer {nom}", { nom: f.name })}><X className="size-5" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      ) : null}
      {voice.state !== "off" ? (
        <div className="flex h-11 items-center gap-2">
          <button type="button" onClick={voice.cancel} disabled={busy} className={cn(round, "hover:text-danger")} aria-label={t("Supprimer le vocal")}><Trash2 className="size-5" aria-hidden="true" /></button>
          <p className="flex flex-1 items-center gap-2 text-sm font-medium" role="status">
            <span className={cn("size-3 rounded-full bg-danger", voice.state === "on" && "animate-pulse")} aria-hidden="true" />
            <span className="tabular-nums">{mmss(voice.secs)}</span>
            <span className="text-muted">{voice.state === "full" ? t("3 minutes maximum") : t("Enregistrement")}</span>
          </p>
          <Button type="button" onClick={sendVoice} loading={busy} className="h-11" icon={<Send className="size-5" aria-hidden="true" />}>{t("Envoyer")}</Button>
        </div>
      ) : (
        <div className="flex items-end gap-1">
          <input ref={picker} type="file" multiple accept={`image/*,${FILE_ACCEPT}`} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
          <button type="button" onClick={() => picker.current?.click()} disabled={busy} className={round} aria-label={t("Ajouter une photo ou un fichier")} title={t("Ajouter une photo ou un fichier")}><Plus className="size-6" aria-hidden="true" /></button>
          <label htmlFor="chat-text" className="sr-only">{t("Votre message")}</label>
          <textarea ref={area} id="chat-text" value={text} onChange={(e) => { setText(e.target.value); if (e.target.value.trim()) typing(); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} rows={1} maxLength={4000} placeholder={t("Écrire à {nom}", { nom: title })} className="max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] border border-border bg-surface px-4 py-2.5 text-base focus:border-accent focus:ring-1 focus:ring-accent focus:rounded-[22px]! focus:outline-none! sm:text-sm sm:leading-6" />
          {ready || busy
            ? <Button type="submit" className="ml-1 size-11 rounded-full px-0" loading={busy} aria-label={t("Envoyer")} icon={<Send className="size-5" aria-hidden="true" />} />
            : <button type="button" onClick={() => { setError(null); void voice.start(); }} className={round} aria-label={t("Enregistrer un vocal")} title={t("Enregistrer un vocal")}><Mic className="size-6" aria-hidden="true" /></button>}
        </div>
      )}
      {error ? <p className="px-2 pt-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
    </form>
  );
}
