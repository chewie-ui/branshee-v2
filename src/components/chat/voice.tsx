"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { MAX_VOICE_SECONDS } from "@/lib/chat";
import { mmss } from "@/lib/use-wav-recorder";
import { fileUrl } from "./types";

let playing: HTMLAudioElement | null = null;

/** Lecteur d'un vocal : un seul joue à la fois. La durée vient du serveur (un enregistrement du navigateur ne la donne pas toujours). */
export function VoicePlayer({ id, seconds, mine }: { id: string; seconds: number; mine: boolean }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [broken, setBroken] = useState(false);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.play().catch(() => setBroken(true));
  };
  if (broken) return <a href={fileUrl(id, true)} download className="underline">{t("Télécharger le vocal")} ({mmss(seconds)})</a>;
  return (
    <div className="flex w-56 max-w-full items-center gap-3">
      <audio ref={audio} src={fileUrl(id)} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }} onTimeUpdate={(e) => setAt(Math.min(seconds, e.currentTarget.currentTime))} />
      <button type="button" onClick={toggle} aria-label={on ? t("Pause") : t("Écouter le vocal")} className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", mine ? "bg-accent-foreground text-accent" : "bg-accent text-accent-foreground")}>
        {on ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />}
      </button>
      <input type="range" min={0} max={seconds} step={0.1} value={at} onTouchStart={(e) => e.stopPropagation()} onChange={(e) => { const v = Number(e.target.value); setAt(v); if (audio.current) audio.current.currentTime = v; }} aria-label={t("Position dans le vocal")} className={cn("h-6 min-w-0 flex-1", mine ? "accent-current" : "accent-accent")} />
      <span className="w-9 shrink-0 text-right text-xs tabular-nums">{mmss(Math.round(on || at ? at : seconds))}</span>
    </div>
  );
}

export type Voice = { blob: Blob; seconds: number };

/** Enregistreur de vocal, léger (32 kbit/s, environ 0,25 Mo la minute). MP4 d'abord : c'est le seul format lu par tous les iPhone. */
export function useVoice(onError: (m: string) => void) {
  const [state, setState] = useState<"off" | "on" | "full">("off");
  const [secs, setSecs] = useState(0);
  const rec = useRef<{ r: MediaRecorder; done: Promise<Blob>; from: number; length: number | null } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const asking = useRef(false);

  const halt = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const c = rec.current;
    if (!c) return;
    c.length ??= Math.max(1, Math.min(MAX_VOICE_SECONDS, Math.round((Date.now() - c.from) / 1000)));
    if (c.r.state !== "inactive") c.r.stop();
    c.r.stream.getTracks().forEach((x) => x.stop());
  };
  useEffect(() => () => halt(), []);

  const start = async () => {
    if (asking.current || rec.current) return;
    asking.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mimeType = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const done = new Promise<Blob>((ok) => { r.onstop = () => ok(new Blob(parts, { type: r.mimeType })); });
      rec.current = { r, done, from: Date.now(), length: null };
      r.start();
      setSecs(0);
      setState("on");
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - (rec.current?.from ?? 0)) / 1000);
        setSecs(Math.min(MAX_VOICE_SECONDS, s));
        if (s >= MAX_VOICE_SECONDS) { halt(); setState("full"); }
      }, 250);
    } catch {
      onError("Micro refusé : autorisez-le pour Skydev dans les réglages de votre téléphone ou de votre navigateur.");
    } finally { asking.current = false; }
  };
  const cancel = () => { halt(); rec.current = null; setState("off"); };
  const finish = async (): Promise<Voice | null> => {
    const c = rec.current;
    if (!c) return null;
    halt();
    const blob = await c.done;
    rec.current = null;
    setState("off");
    return blob.size ? { blob, seconds: c.length ?? 1 } : null;
  };
  return { state, secs, start, cancel, finish };
}
