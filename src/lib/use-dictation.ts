"use client";

import { useEffect, useRef, useState } from "react";

/** Dictée vocale du navigateur (Chrome, Edge, Safari) : aucune bibliothèque, aucun coût. Absente sur Firefox. */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
const ctor = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** `onText` reçoit le texte entendu (au fur et à mesure) ; `onDone` le texte final quand on se tait. */
export function useDictation(onText: (t: string) => void, onDone?: (t: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [denied, setDenied] = useState(false);
  const rec = useRef<Recognition | null>(null);
  useEffect(() => setSupported(!!ctor()), []); // eslint-disable-line react-hooks/set-state-in-effect
  useEffect(() => () => rec.current?.abort(), []);
  const start = () => {
    const C = ctor();
    if (!C || listening) return;
    const r = new C();
    let heard = "";
    r.lang = "fr-BE";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      heard = Array.from(e.results).map((x) => x[0]?.transcript ?? "").join(" ").trim();
      onText(heard);
    };
    r.onerror = (e) => { if (e.error === "not-allowed") setDenied(true); };
    r.onend = () => {
      setListening(false);
      if (heard.trim()) onDone?.(heard.trim());
    };
    rec.current = r;
    setDenied(false);
    setListening(true);
    r.start();
  };
  const stop = () => rec.current?.stop();
  const abort = () => { rec.current?.abort(); setListening(false); };
  return { supported, listening, denied, start, stop, abort };
}
