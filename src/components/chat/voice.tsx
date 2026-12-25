"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { MAX_VOICE_SECONDS } from "@/lib/chat";
import { mmss } from "@/lib/use-wav-recorder";
import { fileUrl } from "./types";

let playing: HTMLAudioElement | null = null;

const BARS = 32;

/** Hauteurs de l'onde (32 chiffres de 0 à 9), calculées sur l'appareil. Vide si le son ne se décode pas : le vocal part quand même. */
export async function voicePeaks(blob: Blob): Promise<string> {
  try {
    const ctx = new AudioContext();
    const pcm = (await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0);
    void ctx.close();
    const size = Math.max(1, Math.floor(pcm.length / BARS));
    const rms = Array.from({ length: BARS }, (_, i) => {
      let sum = 0, n = 0;
      for (let k = i * size; k < Math.min(pcm.length, (i + 1) * size); k += 4) { sum += pcm[k]! ** 2; n++; }
      return n ? Math.sqrt(sum / n) : 0;
    });
    const max = Math.max(...rms, 0.005);
    return rms.map((r) => Math.min(9, Math.round((r / max) ** 0.7 * 9))).join("");
  } catch { return ""; }
}

/**
 * Lecteur d'un vocal : un seul joue à la fois. L'onde se remplit à chaque image de l'écran (le navigateur, lui, ne donne
 * la position que quatre fois par seconde). La durée vient du serveur : un enregistrement ne la contient pas toujours.
 */
export function VoicePlayer({ id, seconds, peaks, mine }: { id: string; seconds: number; peaks: string | null; mine: boolean }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const wave = useRef<HTMLDivElement>(null);
  const clock = useRef({ at: 0, since: 0, frame: 0, drag: false, wanted: null as number | null });
  const [on, setOn] = useState(false);
  const [shown, setShown] = useState(0);
  const [broken, setBroken] = useState(false);
  useEffect(() => { const c = clock.current; return () => cancelAnimationFrame(c.frame); }, []);

  const paint = (at: number) => {
    const v = Math.min(seconds, Math.max(0, at));
    clock.current.at = v;
    wave.current?.style.setProperty("--left", `${100 - (v / seconds) * 100}%`);
    setShown(Math.floor(v));
  };
  const loop = (now: number) => {
    const a = audio.current, c = clock.current;
    cancelAnimationFrame(c.frame);
    if (!a || a.paused) return;
    c.since ||= now;
    if (!c.drag) {
      // On avance avec l'horloge et on se recale doucement sur le son, sans jamais sauter.
      const next = c.at + (a.readyState > 2 ? (now - c.since) / 1000 : 0), gap = a.currentTime - next;
      paint(Math.abs(gap) > 0.4 ? a.currentTime : next + gap * 0.08);
    }
    c.since = now;
    c.frame = requestAnimationFrame(loop);
  };
  const seek = (at: number) => {
    const a = audio.current;
    paint(at);
    if (!a) return;
    if (a.readyState > 0) a.currentTime = clock.current.at; else clock.current.wanted = clock.current.at;
  };
  const seekTo = (x: number) => { const r = wave.current!.getBoundingClientRect(); seek(((x - r.left) / r.width) * seconds); };
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.play().catch((e: unknown) => { if (!(e instanceof DOMException && e.name === "AbortError")) setBroken(true); });
  };
  if (broken) return <a href={fileUrl(id, true)} download className="underline">{t("Télécharger le vocal")} ({mmss(seconds)})</a>;
  const bars = (className: string, style?: React.CSSProperties) => (
    <div className={cn("absolute inset-0 flex items-center gap-[2px]", className)} style={style}>
      {Array.from({ length: BARS }, (_, i) => <span key={i} className="flex-1 rounded-full bg-current" style={{ height: `${peaks ? 14 + Number(peaks[i]) * 9.5 : 30}%` }} />)}
    </div>
  );
  return (
    <div className="flex w-64 max-w-full items-center gap-3">
      <audio
        ref={audio} src={fileUrl(id)} preload="none"
        onLoadedMetadata={(e) => { const c = clock.current; if (c.wanted !== null) { e.currentTarget.currentTime = c.wanted; c.wanted = null; } }}
        onPlay={() => { setOn(true); clock.current.since = 0; clock.current.frame = requestAnimationFrame(loop); }}
        onPause={() => { setOn(false); cancelAnimationFrame(clock.current.frame); }}
        onEnded={(e) => { setOn(false); e.currentTarget.currentTime = 0; paint(0); }}
        onError={(e) => { if (e.currentTarget.error) setBroken(true); }}
      />
      <button type="button" onClick={toggle} aria-label={on ? t("Pause") : t("Écouter le vocal")} className={cn("flex size-11 shrink-0 items-center justify-center rounded-full transition-transform duration-150 active:scale-95", mine ? "bg-accent-foreground text-accent" : "bg-accent text-accent-foreground")}>
        {on ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />}
      </button>
      <div
        ref={wave} data-seek role="slider" tabIndex={0} aria-label={t("Position dans le vocal")} aria-valuemin={0} aria-valuemax={seconds} aria-valuenow={shown} aria-valuetext={mmss(shown)}
        onPointerDown={(e) => { if (e.button) return; clock.current.drag = true; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (clock.current.drag) paint(((e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.offsetWidth) * seconds); }}
        onPointerUp={(e) => { if (clock.current.drag) seekTo(e.clientX); clock.current.drag = false; }}
        onPointerCancel={() => { clock.current.drag = false; if (audio.current) paint(audio.current.currentTime); }}
        onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); seek(clock.current.at + d); } }}
        className="relative h-9 min-w-0 flex-1 cursor-pointer touch-pan-y rounded" style={{ "--left": "100%" } as React.CSSProperties}
      >
        {bars("opacity-35")}
        {bars(mine ? "" : "text-accent", { clipPath: "inset(0 var(--left) 0 0)" })}
      </div>
      <span className="w-9 shrink-0 text-right text-xs tabular-nums">{mmss(on || shown ? shown : seconds)}</span>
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
