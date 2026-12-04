"use client";

import { useEffect, useRef, useState } from "react";

export const MAX_SECONDS = 5 * 60;

/** Audio enregistré → WAV mono 16 kHz (format de la transcription sur le serveur), converti dans le navigateur. */
export async function toWav16k(blob: Blob): Promise<File> {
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

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Enregistre au micro (5 min max) et rend un WAV 16 kHz à la fin. */
export function useWavRecorder(onDone: (wav: File) => void, onError: (msg: string) => void) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cb = useRef({ onDone, onError });
  useEffect(() => { cb.current = { onDone, onError }; });

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    if (rec.current?.state === "recording") rec.current.stop();
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    setRecording(false);
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = async () => {
        try {
          cb.current.onDone(await toWav16k(new Blob(chunks.current, { type: r.mimeType })));
        } catch {
          cb.current.onError("Enregistrement illisible : réessayez.");
        }
      };
      rec.current = r;
      r.start(1000);
      setSecs(0);
      setRecording(true);
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch {
      cb.current.onError("Micro refusé : autorisez-le dans le navigateur pour dicter.");
    }
  };
  return { recording, secs, start, stop };
}
