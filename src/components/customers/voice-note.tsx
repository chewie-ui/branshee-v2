"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { mmss, useWavRecorder } from "@/lib/use-wav-recorder";
import { tidyVoiceNoteAction, transcribeVoiceNote } from "@/server/actions/care-dictation";
import { saveNote } from "@/server/actions/customers";

/**
 * Note dictée sur la fiche d'un client, pour tous les métiers : on parle, le texte s'écrit (transcrit sur le serveur),
 * l'IA le met au propre (titre, note, à faire), on relit, on enregistre dans les notes du client.
 */
export function VoiceNote({ customerId, today, aiAvailable, health }: { customerId: string; today: string; aiAvailable: boolean; health: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"transcribe" | "tidy" | "save" | null>(null);
  const [raw, setRaw] = useState("");
  const [form, setForm] = useState<{ title: string; note: string; todo: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const recorder = useWavRecorder(
    async (wav) => {
      setBusy("transcribe");
      const fd = new FormData();
      fd.set("customerId", customerId);
      fd.set("audio", wav);
      const r = await transcribeVoiceNote(fd).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      setBusy(null);
      if (r.ok) setRaw((t) => (t ? `${t}\n${r.text}` : r.text));
      else setMsg({ ok: false, text: r.error });
    },
    (m) => setMsg({ ok: false, text: m }),
  );

  const tidy = async () => {
    setBusy("tidy");
    setMsg(null);
    const r = await tidyVoiceNoteAction(customerId, raw).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
    setBusy(null);
    if (r.ok) setForm({ title: r.title, note: r.note, todo: r.todo });
    else setMsg({ ok: false, text: r.error });
  };

  const save = async () => {
    const f = form ?? { title: "Note dictée", note: raw, todo: "" };
    setBusy("save");
    const fd = new FormData();
    fd.set("date", today);
    fd.set("title", f.title);
    fd.set("note", f.note);
    fd.set("todo", f.todo);
    const r = await saveNote(customerId, null, fd).catch(() => ({ error: "Enregistrement impossible." }));
    setBusy(null);
    if (r?.error) { setMsg({ ok: false, text: r.error }); return; }
    setRaw("");
    setForm(null);
    setMsg({ ok: true, text: "Note ajoutée." });
    router.refresh();
  };

  return (
    <Card>
      <CardHeader title="Dicter une note" description="Parlez : le texte s'écrit tout seul, l'IA peut le mettre au propre, vous relisez puis l'ajoutez aux notes." />
      <div className="space-y-4 px-5 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          {recorder.recording ? (
            <Button variant="danger" onClick={recorder.stop} icon={<Square className="size-4 fill-current" aria-hidden="true" />}>Terminer ({mmss(recorder.secs)})</Button>
          ) : form ? null : (
            <Button onClick={() => { setMsg(null); void recorder.start(); }} disabled={!!busy} icon={<Mic className="size-4" aria-hidden="true" />}>{raw ? "Dicter la suite" : "Dicter"}</Button>
          )}
          {recorder.recording ? <span className="inline-flex items-center gap-2 text-sm text-danger" role="status"><span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />J&apos;écoute… (5 min max)</span> : null}
          {busy === "transcribe" ? <span className="text-sm text-muted" role="status">Transcription sur le serveur…</span> : null}
        </div>
        {raw && !form ? (
          <>
            <Field label="Texte dicté (modifiable)" htmlFor={`vn-${customerId}`}>
              <Textarea id={`vn-${customerId}`} value={raw} onChange={(e) => setRaw(e.target.value)} rows={4} maxLength={15000} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {aiAvailable ? <Button variant="secondary" onClick={() => void tidy()} loading={busy === "tidy"} disabled={!!busy} icon={<Sparkles className="size-4" aria-hidden="true" />}>Mettre au propre avec l&apos;IA</Button> : null}
              <Button variant="ghost" onClick={() => void save()} loading={busy === "save"} disabled={!!busy}>Enregistrer tel quel</Button>
            </div>
          </>
        ) : null}
        {form ? (
          <div className="space-y-3 border-t border-border pt-4">
            <Field label="Titre" htmlFor={`vt-${customerId}`}><Input id={`vt-${customerId}`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={120} /></Field>
            <Field label="Note" htmlFor={`vb-${customerId}`}><Textarea id={`vb-${customerId}`} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={6} /></Field>
            <Field label="À faire" htmlFor={`vd-${customerId}`}><Textarea id={`vd-${customerId}`} value={form.todo} onChange={(e) => setForm({ ...form, todo: e.target.value })} rows={2} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void save()} loading={busy === "save"}>Ajouter aux notes</Button>
              <Button variant="ghost" onClick={() => setForm(null)}>Revenir au texte</Button>
            </div>
          </div>
        ) : null}
        <p className="text-xs text-muted">La voix est transcrite sur le serveur Skydev et effacée aussitôt.{aiAvailable ? ` Pour la mise au propre, le texte part chez l'IA sans le nom du client${health ? ", NISS ni coordonnées" : ""}.` : ""}</p>
        {msg ? <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}
