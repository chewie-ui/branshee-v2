"use client";

import { useState } from "react";
import { Mic, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import type { DraftLine } from "@/lib/doc-draft";
import { mmss, useWavRecorder } from "@/lib/use-wav-recorder";
import { draftDocFromText, transcribeDocDictation } from "@/server/actions/doc-draft";

/**
 * « Décrivez, on remplit » : la personne dicte ou tape ce qu'elle veut facturer, l'IA propose les lignes, et l'éditeur
 * se remplit comme si elle les avait tapées. Rien n'est enregistré : elle relit, corrige, puis enregistre comme d'habitude.
 */
export function DocDescribe({ quote, voice, onDraft }: { quote: boolean; voice: boolean; onDraft: (d: { lines: DraftLine[]; notes: string; customerId: string | null }) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"transcribe" | "draft" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const word = quote ? "devis" : "facture";

  const recorder = useWavRecorder(
    async (wav) => {
      setBusy("transcribe");
      const fd = new FormData();
      fd.set("audio", wav);
      const r = await transcribeDocDictation(fd).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      setBusy(null);
      if (r.ok) setText((t) => (t ? `${t}\n${r.text}` : r.text));
      else setMsg({ ok: false, text: r.error });
    },
    (m) => setMsg({ ok: false, text: m }),
  );

  const draft = async () => {
    setBusy("draft");
    setMsg(null);
    const r = await draftDocFromText(text, quote).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    onDraft(r);
    const zero = r.lines.filter((l) => !l.price).length;
    setMsg({ ok: true, text: `${r.lines.length} ligne${r.lines.length > 1 ? "s" : ""} ajoutée${r.lines.length > 1 ? "s" : ""} ci-dessous${zero ? ` (${zero} sans prix : à compléter)` : ""}. Relisez les prix avant d'enregistrer.` });
  };

  return (
    <Card>
      <CardHeader title={`Décrivez votre ${word}, on le remplit`} description="Dites ou écrivez ce que vous voulez facturer, comme vous le diriez à quelqu'un. Les lignes se remplissent, vous corrigez ensuite ce que vous voulez." />
      <div className="space-y-3 p-5">
        <Textarea aria-label={`Description du ${word}`} value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={6000} placeholder="Ex. : création d'un site vitrine 5 pages à 1 200 euros, un an de maintenance à 25 euros par mois, et le logo offert, il vaut 150 euros." />
        <div className="flex flex-wrap items-center gap-3">
          {voice ? (
            recorder.recording ? (
              <Button variant="danger" onClick={recorder.stop} icon={<Square className="size-4 fill-current" aria-hidden="true" />}>Terminer ({mmss(recorder.secs)})</Button>
            ) : (
              <Button variant="secondary" onClick={() => { setMsg(null); void recorder.start(); }} disabled={!!busy} icon={<Mic className="size-4" aria-hidden="true" />}>{text ? "Dicter la suite" : "Dicter"}</Button>
            )
          ) : null}
          <Button onClick={draft} loading={busy === "draft"} disabled={!!busy || recorder.recording || text.trim().length < 8} icon={<Sparkles className="size-4" aria-hidden="true" />}>Remplir le {word}</Button>
          {recorder.recording ? <span className="inline-flex items-center gap-2 text-sm text-danger" role="status"><span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />J&apos;écoute… (5 min max)</span> : null}
          {busy === "transcribe" ? <span className="text-sm text-muted" role="status">Transcription sur le serveur…</span> : null}
        </div>
        {msg ? <p className={msg.ok ? "text-sm text-success" : "text-sm text-danger"} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
        <p className="text-xs text-muted">Un prix n&apos;est jamais inventé : il vient de ce que vous dites ou de votre catalogue, sinon la ligne reste à 0 €. Le nom d&apos;un client déjà enregistré est retiré avant l&apos;envoi à l&apos;IA ; choisissez un nouveau client dans la liste plutôt que de le dicter.</p>
      </div>
    </Card>
  );
}
