"use client";

import { useEffect, useState } from "react";
import { House, UserRound } from "lucide-react";
import { fill, patientText, type PatientLocale } from "@/lib/exercises-text";

type Prompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };
const BUTTON = "inline-flex min-h-14 w-full items-center justify-center rounded-2xl border-2 border-border-strong px-5 text-center text-lg font-bold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Retrouver ses exercices facilement : une icône sur le téléphone, et un compte si on le souhaite. Rien d'obligatoire. */
export function KeepHandy({ token, locale, pro, linked, started }: { token: string; locale: PatientLocale; pro: string; /** Déjà relié à un compte client. */ linked: boolean; /** Au moins une journée validée. */ started: boolean }) {
  const x = patientText(locale);
  const [device, setDevice] = useState<"ios" | "android" | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const alone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    if (!alone) setDevice(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : /Android/.test(ua) ? "android" : null); // eslint-disable-line react-hooks/set-state-in-effect
    const ready = (e: Event) => { e.preventDefault(); setPrompt(e as Prompt); };
    const done = () => setDevice(null);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", ready); window.removeEventListener("appinstalled", done); };
  }, []);
  const add = async () => {
    if (!prompt) return setHelp(true);
    await prompt.prompt().catch(() => {});
    if ((await prompt.userChoice.catch(() => null))?.outcome === "accepted") setDevice(null);
    setPrompt(null);
  };
  const back = encodeURIComponent(`/exercices/${token}`);
  return (
    <>
      {device ? (
        <section className="space-y-4 rounded-3xl bg-surface p-5 sm:p-6">
          <div className="flex gap-4"><House className="mt-1 size-7 shrink-0 text-accent" aria-hidden="true" /><div><h2 className="text-xl font-bold tracking-tight">{x.homeTitle}</h2><p className="mt-1 text-base text-muted">{x.homeText}</p></div></div>
          {help ? <ol role="status" className="list-decimal space-y-2 rounded-2xl bg-surface-muted py-4 pr-4 pl-9 text-lg">{(device === "ios" ? x.homeIos : x.homeAndroid).map((s) => <li key={s}>{s}</li>)}</ol> : <button type="button" onClick={add} className={BUTTON}>{x.homeButton}</button>}
        </section>
      ) : null}
      {linked || started ? (
        <section className="space-y-4 rounded-3xl bg-surface p-5 sm:p-6">
          <div className="flex gap-4"><UserRound className="mt-1 size-7 shrink-0 text-accent" aria-hidden="true" /><div><h2 className="text-xl font-bold tracking-tight">{linked ? x.spaceTitle : x.accountTitle}</h2><p className="mt-1 text-base text-muted">{linked ? x.spaceText : fill(x.accountText, { pro })}</p></div></div>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace client peut vivre sur une autre adresse */}
          {linked ? <a href="/espace-client" className={BUTTON}>{x.spaceButton}</a> : <><a href={`/inscription?client=1&suite=${back}`} className={BUTTON}>{x.accountButton}</a><p className="text-center text-base"><a href={`/connexion?suite=${back}`} className="inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">{x.accountLogin}</a></p></>}
        </section>
      ) : null}
    </>
  );
}
