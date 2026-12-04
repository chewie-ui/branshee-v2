"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Mic, ShieldCheck, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/field";
import { reportFromDictation, saveDictation, setCareAi, summarizeDictation, transcribeDictation } from "@/server/actions/care-dictation";

const MAX_SECONDS = 5 * 60;

/** Audio enregistré → WAV mono 16 kHz (le format de la transcription sur le serveur), fait dans le navigateur. */
async function toWav16k(blob: Blob): Promise<File> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i]!)) * 0x7fff, true);
  return new File([buf], "dictee.wav", { type: "audio/wav" });
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Dictée de séance : la kiné parle, le texte apparaît (transcrit sur le serveur), l'IA en fait le résumé de séance
 * et le rapport au médecin (texte anonymisé), elle relit, corrige, puis ajoute au dossier.
 */
export function SessionDictation({ episodeId, aiOn, canSetup, aiAvailable, today }: { episodeId: string; aiOn: boolean; canSetup: boolean; aiAvailable: boolean; today: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<"idle" | "rec" | "transcribing" | "summarizing">("idle");
  const [secs, setSecs] = useState(0);
  const [text, setText] = useState("");
  const [out, setOut] = useState<{ seance: string; evaluation: string; courrier: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [accept, setAccept] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const start = async () => {
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => void finish(new Blob(chunks.current, { type: r.mimeType }));
      rec.current = r;
      r.start(1000);
      setSecs(0);
      setPhase("rec");
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch {
      setMsg({ ok: false, text: "Micro refusé : autorisez-le dans le navigateur pour dicter." });
    }
  };
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    if (rec.current?.state === "recording") rec.current.stop();
    rec.current?.stream.getTracks().forEach((t) => t.stop());
  };
  const finish = async (blob: Blob) => {
    setPhase("transcribing");
    try {
      const fd = new FormData();
      fd.set("episodeId", episodeId);
      fd.set("audio", await toWav16k(blob));
      const r = await transcribeDictation(fd);
      if (r.ok) setText((t) => (t ? `${t}\n${r.text}` : r.text));
      else setMsg({ ok: false, text: r.error });
    } catch {
      setMsg({ ok: false, text: "Envoi impossible. Vérifiez votre connexion." });
    }
    setPhase("idle");
  };

  const summarize = async () => {
    setPhase("summarizing");
    setMsg(null);
    const r = await summarizeDictation(episodeId, text).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
    setPhase("idle");
    if (r.ok) setOut({ seance: r.seance, evaluation: r.evaluation, courrier: r.courrier });
    else setMsg({ ok: false, text: r.error });
  };

  const act = async (what: "save" | "report" | "enable") => {
    setBusy(what);
    setMsg(null);
    try {
      if (what === "enable") {
        const r = await setCareAi(true, accept);
        setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
        if (r.ok) router.refresh();
      } else if (what === "save" && out) {
        const r = await saveDictation(episodeId, { seance: out.seance, evaluation: out.evaluation, date: today });
        setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
        if (r.ok) router.refresh();
      } else if (what === "report" && out) {
        const r = await reportFromDictation(episodeId, out.courrier);
        if (r.ok) { setReport(`/app/clients/${r.customerId}/documents/${r.key}`); setMsg({ ok: true, text: r.message }); }
        else setMsg({ ok: false, text: r.error });
      }
    } catch {
      setMsg({ ok: false, text: "Action impossible. Vérifiez votre connexion." });
    }
    setBusy(null);
  };

  const working = phase === "transcribing" || phase === "summarizing";
  return (
    <Card>
      <CardHeader title="Dicter la séance" description="Parlez pendant ou après la séance : le texte s'écrit, puis l'IA prépare le résumé et le rapport au médecin. Vous relisez avant d'enregistrer." />
      <div className="space-y-4 px-5 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          {phase === "rec" ? (
            <Button variant="danger" onClick={stop} icon={<Square className="size-4 fill-current" aria-hidden="true" />}>Terminer ({mmss(secs)})</Button>
          ) : (
            <Button onClick={() => void start()} disabled={working} icon={<Mic className="size-4" aria-hidden="true" />}>{text ? "Dicter la suite" : "Dicter"}</Button>
          )}
          {phase === "rec" ? <span className="inline-flex items-center gap-2 text-sm text-danger" role="status"><span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />J&apos;écoute… (5 min max)</span> : null}
          {phase === "transcribing" ? <span className="text-sm text-muted" role="status">Transcription sur le serveur… (environ la moitié de la durée de la dictée)</span> : null}
        </div>
        <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />La voix est transcrite sur le serveur Skydev et effacée aussitôt. Pour le résumé, seul le texte part chez l&apos;IA, sans nom, NISS ni coordonnées du patient.</p>

        {text || phase !== "idle" ? (
          <Field label="Texte dicté (modifiable)" htmlFor={`dictee-${episodeId}`}>
            <Textarea id={`dictee-${episodeId}`} value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={15000} />
          </Field>
        ) : null}

        {text.trim().length >= 15 && !out ? (
          aiOn && aiAvailable ? (
            <Button variant="secondary" onClick={() => void summarize()} loading={phase === "summarizing"} disabled={working} icon={<Sparkles className="size-4" aria-hidden="true" />}>Résumer et préparer le rapport au médecin</Button>
          ) : canSetup && aiAvailable ? (
            <div className="rounded-xl border border-border bg-surface-muted p-4 text-sm">
              <p className="font-medium">Activer le résumé par IA pour le cabinet</p>
              <p className="mt-1 text-muted">Le texte dicté, anonymisé (sans nom, NISS, date de naissance ni coordonnées), est envoyé à Anthropic (Claude) pour rédiger le résumé et le rapport. La voix reste sur le serveur. Vous restez responsable du dossier : relisez toujours avant d&apos;enregistrer. Mentionnez ce traitement dans votre information aux patients.</p>
              <label className="mt-3 flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4" checked={accept} onChange={(e) => setAccept(e.target.checked)} />J&apos;accepte, pour le cabinet, l&apos;envoi du texte anonymisé à l&apos;IA.</label>
              <Button className="mt-3" onClick={() => void act("enable")} loading={busy === "enable"} disabled={!accept}>Activer</Button>
            </div>
          ) : (
            <p className="text-sm text-muted">{aiAvailable ? "Le résumé par IA n'est pas activé : le responsable du cabinet peut l'activer ici." : "Le résumé par IA n'est pas disponible pour le moment. Vous pouvez copier le texte dans le dossier."}</p>
          )
        ) : null}

        {out ? (
          <div className="space-y-4 border-t border-border pt-4">
            <Field label="Séance (ira dans « Séances et consignes »)" htmlFor={`s-${episodeId}`}>
              <Textarea id={`s-${episodeId}`} value={out.seance} onChange={(e) => setOut({ ...out, seance: e.target.value })} rows={6} />
            </Field>
            <Field label="Évolution (ira dans « Évaluations », facultatif)" htmlFor={`e-${episodeId}`}>
              <Textarea id={`e-${episodeId}`} value={out.evaluation} onChange={(e) => setOut({ ...out, evaluation: e.target.value })} rows={3} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void act("save")} loading={busy === "save"}>Ajouter au dossier</Button>
              <Button variant="ghost" onClick={() => { setOut(null); }}>Recommencer le résumé</Button>
            </div>
            <Field label="Rapport au médecin prescripteur" htmlFor={`c-${episodeId}`}>
              <Textarea id={`c-${episodeId}`} value={out.courrier} onChange={(e) => setOut({ ...out, courrier: e.target.value })} rows={10} />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => void act("report")} loading={busy === "report"} icon={<FileText className="size-4" aria-hidden="true" />}>Créer le rapport (brouillon)</Button>
              {report ? <Link href={report} className="text-sm font-medium text-accent hover:underline">Ouvrir le rapport pour le relire, l&apos;imprimer ou l&apos;envoyer</Link> : null}
            </div>
          </div>
        ) : null}

        {msg ? <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}
