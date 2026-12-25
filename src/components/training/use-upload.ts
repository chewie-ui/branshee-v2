"use client";

import { useCallback, useRef } from "react";
import { CHUNK } from "@/lib/training";
import { startTrainingFile } from "@/server/actions/training";

type Done = { ok: true; id: string; hevc: boolean } | { ok: false; error: string };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OFFLINE = "Connexion perdue. Vérifiez votre réseau, puis réessayez.";

/** Envoi par morceaux : avancement réel, et reprise automatiquement quand le réseau coupe un moment. */
export function useUpload() {
  const run = useRef<AbortController | null>(null);
  const cancel = useCallback(() => run.current?.abort(), []);
  const send = useCallback(async (file: Blob, kind: "video" | "photo", onProgress: (part: number) => void): Promise<Done> => {
    const stop = new AbortController();
    if (kind === "video") run.current = stop;
    const started = await startTrainingFile({ kind, size: file.size }).catch(() => ({ ok: false as const, error: OFFLINE }));
    if (!started.ok) return started;
    let at = 0, misses = 0;
    while (true) {
      try {
        const res = await fetch(`/api/formation/fichier/${started.id}?debut=${at}`, { method: "PUT", body: file.slice(at, at + CHUNK), headers: { "Content-Type": "application/octet-stream" }, signal: stop.signal });
        const r = (await res.json().catch(() => ({}))) as { received?: number; ready?: boolean; hevc?: boolean; error?: string };
        // Le serveur dit où il en est : on repart de là.
        if (res.status === 409 && typeof r.received === "number") { at = r.received; if (++misses > 8) return { ok: false, error: OFFLINE }; continue; }
        if (!res.ok) { if (res.status < 500) return { ok: false, error: r.error ?? "L'envoi a été refusé." }; throw new Error(String(res.status)); }
        at = r.received ?? at; misses = 0;
        onProgress(at / file.size);
        if (r.ready) return { ok: true, id: started.id, hevc: !!r.hevc };
      } catch {
        if (stop.signal.aborted) return { ok: false, error: "" };
        if (++misses > 8) return { ok: false, error: OFFLINE };
        await wait(Math.min(8000, 700 * 2 ** (misses - 1)));
      }
    }
  }, []);
  return { send, cancel };
}

/** Image d'ouverture et durée, prises dans la vidéo sur l'appareil. Sans succès : pas d'image, et la vidéo part quand même. */
export async function readVideo(file: File): Promise<{ poster: Blob | null; seconds: number | null }> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  const on = (name: string) => new Promise<void>((ok, no) => { v.addEventListener(name, () => ok(), { once: true }); v.addEventListener("error", () => no(new Error("video")), { once: true }); setTimeout(() => no(new Error("lent")), 8000); });
  try {
    const loaded = on("loadeddata"); v.src = url; v.load(); await loaded;
    const seconds = Number.isFinite(v.duration) ? Math.round(v.duration) : null;
    const seeked = on("seeked"); v.currentTime = Math.min(1, (v.duration || 2) / 2); await seeked;
    if (!v.videoWidth) return { poster: null, seconds };
    const k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    return { poster: await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82)), seconds };
  } catch { return { poster: null, seconds: null }; } finally { v.removeAttribute("src"); URL.revokeObjectURL(url); }
}

/** `access` : lien de la tablette, qui n'a pas de compte. */
export const fileUrl = (id: string, access?: string) => `/api/formation/fichier/${id}${access ? `?acces=${access}` : ""}`;
