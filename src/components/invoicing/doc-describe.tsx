"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Mic, ScanLine, Sparkles, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import type { DraftLine } from "@/lib/doc-draft";
import { mmss, useWavRecorder } from "@/lib/use-wav-recorder";
import { shrink } from "@/lib/shrink-image";
import { draftDocFromFiles, draftDocFromText, transcribeDocDictation } from "@/server/actions/doc-draft";

/**
 * « Décrivez, on remplit » : la personne dicte ou tape ce qu'elle veut facturer, l'IA propose les lignes, et l'éditeur
 * se remplit comme si elle les avait tapées. Rien n'est enregistré : elle relit, corrige, puis enregistre comme d'habitude.
 */
export function DocDescribe({ quote, voice, scan = false, onDraft }: { quote: boolean; voice: boolean; scan?: boolean; onDraft: (d: { lines: DraftLine[]; notes: string; customerId: string | null; date?: string | null; validUntil?: string | null }) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"transcribe" | "draft" | "scan" | null>(null);
  const [pages, setPages] = useState<File[]>([]);
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const scanBox = useRef<HTMLDivElement>(null);
  // Lien « Scannez-le » depuis les devis importés : on amène la personne sur le bon bloc.
  useEffect(() => { if (scan && location.hash === "#scanner") scanBox.current?.scrollIntoView({ block: "center" }); }, [scan]);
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

  const readPages = async () => {
    setBusy("scan");
    setScanMsg(null);
    const fd = new FormData();
    // Photos réduites ici (1 800 px) : plusieurs pages passent vite et sans dépasser la limite d'envoi.
    for (const f of pages) fd.append("file", await shrink(f, 1800, 0.85), f.name);
    const r = await draftDocFromFiles(fd, quote).catch(() => ({ ok: false as const, error: "Envoi impossible : fichiers trop lourds ou connexion coupée." }));
    setBusy(null);
    if (!r.ok) return setScanMsg({ ok: false, text: r.error });
    onDraft(r);
    setPages([]);
    const n = r.lines.length;
    const zero = r.lines.filter((l) => !l.price).length;
    const who = r.clientName ? (r.customerId ? ` Client reconnu : ${r.clientName}.` : ` Client lu : « ${r.clientName} », pas encore dans votre liste : choisissez-le ou créez-le plus bas.`) : "";
    const ref = r.number || r.date ? ` Document d'origine : ${[r.number ? `n° ${r.number}` : "", r.date ? `du ${r.date.split("-").reverse().join("/")}` : ""].filter(Boolean).join(" ")}.` : "";
    setScanMsg({ ok: true, text: `${n} ligne${n > 1 ? "s" : ""} recopiée${n > 1 ? "s" : ""} ci-dessous${zero ? ` (${zero} sans prix lisible : à compléter)` : ""}.${r.inclVat ? " Les prix étaient TVA comprise : ils ont été ramenés hors TVA." : ""}${who}${ref} Relisez tout avant d'enregistrer.` });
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
        {scan ? (
          <div ref={scanBox} id="scanner" className="scroll-mt-24 border-t border-border pt-4">
            <h3 className="font-medium">Ou scannez un {word} déjà fait</h3>
            <p className="mt-1 max-w-prose text-sm text-muted">Sur papier ou dans un autre logiciel : ajoutez une photo par page, ou le PDF. Les lignes sont recopiées ci-dessous, et vous les modifiez comme si vous les aviez tapées.</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 text-sm font-medium hover:bg-surface-muted focus-within:outline-2 focus-within:outline-accent">
                <FileText className="size-4 text-muted" aria-hidden="true" />{pages.length ? "Ajouter une page" : "Choisir les photos ou le PDF"}
                <input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" disabled={!!busy} onChange={(e) => { const add = [...(e.target.files ?? [])]; e.target.value = ""; setScanMsg(null); setPages((l) => [...l, ...add].slice(0, 8)); }} />
              </label>
              <Button variant="secondary" onClick={readPages} loading={busy === "scan"} disabled={!!busy || !pages.length} icon={<ScanLine className="size-4" aria-hidden="true" />}>Lire {pages.length > 1 ? `les ${pages.length} pages` : "le document"}</Button>
              {busy === "scan" ? <span className="text-sm text-muted" role="status">Lecture en cours, jusqu&apos;à une minute…</span> : null}
            </div>
            {pages.length ? (
              <ul className="mt-2 space-y-1">
                {pages.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">Page {i + 1} : {f.name}</span>
                    <button type="button" aria-label={`Retirer ${f.name}`} disabled={!!busy} onClick={() => setPages((l) => l.filter((_, j) => j !== i))} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-4" aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            ) : null}
            {scanMsg ? <p className={scanMsg.ok ? "mt-2 text-sm text-success" : "mt-2 text-sm text-danger"} role={scanMsg.ok ? "status" : "alert"}>{scanMsg.text}</p> : null}
            <p className="mt-2 text-xs text-muted">Les photos sont envoyées à l&apos;IA pour être lues, puis ne sont pas gardées. Un prix illisible reste à 0 € : il n&apos;est jamais deviné.</p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
