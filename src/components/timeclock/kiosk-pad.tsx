"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Coffee, Delete, LogIn, LogOut, Play, type LucideIcon } from "lucide-react";
import { SKY_WIDTH } from "@/components/app/sky-nav";
import { KioskSetup } from "@/components/timeclock/kiosk-setup";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { fmtDuration } from "@/lib/timeclock";
import { kioskClock } from "@/server/actions/clock-kiosk";

type Person = { id: string; name: string; photo: string | null; hasPin: boolean; state: "off" | "working" | "break" };
type Logged = { name: string; state: "off" | "working" | "break" | "done"; minutesToday: number; message?: string };
type Action = "status" | "in" | "break" | "resume" | "out";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const STATE = {
  working: { label: "En service", dot: "bg-success", text: "text-success" },
  break: { label: "En pause", dot: "bg-warning", text: "text-warning" },
  off: { label: "Pas en service", dot: "bg-border-strong", text: "text-muted" },
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Borne de pointage (tablette partagée) : on touche son nom, on saisit son code, on pointe. Revient automatiquement à la liste. */
export function KioskPad({ token, businessName, timezone, people }: { token: string; businessName: string; timezone: string; people: Person[] }) {
  const router = useRouter();
  const [who, setWho] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [logged, setLogged] = useState<Logged | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [clock, setClock] = useState(() => new Date());
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  // Sécurité : retour automatique à la liste après 20 s sans action (le code n'est jamais gardé).
  useEffect(() => {
    if (!who) return;
    const id = setTimeout(() => reset(), logged?.message ? 5000 : 20000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, logged, pin]);
  // Liste à jour (qui est en service) toutes les minutes.
  useEffect(() => {
    const id = setInterval(() => { if (!who) router.refresh(); }, 60000);
    return () => clearInterval(id);
  }, [who, router]);

  const stopWait = () => { if (wait.current) clearTimeout(wait.current); wait.current = null; };
  function reset() {
    stopWait();
    setWho(null);
    setPin("");
    setLogged(null);
    setError(null);
    router.refresh();
  }
  const send = (action: Action, code = pin) => {
    stopWait();
    start(async () => {
      if (!who) return;
      const r = await kioskClock(token, who.id, code, action).catch(() => ({ ok: false as const, error: "Pas de connexion. Vérifiez le Wi-Fi de la tablette, puis réessayez." }));
      if (!r.ok) { setError(r.error); setPin(""); if (action !== "status") setLogged(null); return; }
      setError(null);
      setLogged({ name: r.name, state: r.state, minutesToday: r.minutesToday, message: r.message });
    });
  };
  const press = (d: string) => {
    if (pending || logged || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError(null);
    stopWait();
    // Un code fait 4 à 6 chiffres : à 4 ou 5, on laisse le temps de taper la suite avant de l'envoyer.
    if (next.length === 6) send("status", next);
    else if (next.length >= 4) wait.current = setTimeout(() => send("status", next), 1100);
  };
  const erase = () => { if (pending) return; stopWait(); setPin((p) => p.slice(0, -1)); setError(null); };

  // Borne avec un clavier (ordinateur au comptoir) : les chiffres marchent aussi.
  const keys = useRef({ press, erase, reset, send, pin });
  useEffect(() => { keys.current = { press, erase, reset, send, pin }; });
  const typing = !!who?.hasPin && !logged;
  useEffect(() => {
    if (!who) return;
    const on = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === "Escape") k.reset();
      else if (!typing || e.metaKey || e.ctrlKey || e.altKey) return;
      else if (/^\d$/.test(e.key)) k.press(e.key);
      else if (e.key === "Backspace") k.erase();
      else if (e.key === "Enter" && k.pin.length >= 4 && document.activeElement === document.body) k.send("status");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [who, typing]);

  const time = new Intl.DateTimeFormat("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(clock);
  const date = cap(new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: timezone }).format(clock));
  const key = cn("flex h-16 items-center justify-center rounded-2xl bg-surface-muted text-2xl font-semibold transition-[background-color,transform] duration-150 select-none hover:bg-border active:scale-95 motion-reduce:active:scale-100 disabled:opacity-50", FOCUS);

  return (
    <div data-look="sky" className="flex min-h-dvh flex-col overscroll-none select-none [-webkit-touch-callout:none]">
      <header className="edge-top">
        <div className={cn(SKY_WIDTH, "flex min-h-20 items-center justify-between gap-4 py-3")}>
          <span className="origin-left scale-125"><Brand brand="skydev" /></span>
          {who ? <p className="text-3xl font-bold tracking-tight tabular-nums" suppressHydrationWarning>{time}</p> : <p className="min-w-0 text-right text-lg leading-tight font-medium break-words text-muted">{businessName}</p>}
        </div>
      </header>

      <main className={cn(SKY_WIDTH, "flex flex-1 flex-col items-center justify-center pt-4 pb-12")}>
        {!who ? (
          <>
            <h1 className="sr-only">Pointage</h1>
            <p className="text-[clamp(5rem,18vw,9rem)] leading-none font-bold tracking-[-0.05em] tabular-nums" suppressHydrationWarning>{time}</p>
            <p className="mt-3 text-xl text-muted" suppressHydrationWarning>{date}</p>
            {people.length ? (
              <section className="mt-12 w-full" aria-labelledby="qui">
                <h2 id="qui" className="mb-6 text-center text-2xl font-semibold tracking-tight">Touchez votre nom pour pointer</h2>
                <ul className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:justify-center sm:gap-4">
                  {people.map((p) => (
                    <li key={p.id} className="last:odd:max-sm:col-span-2 sm:w-52">
                      <button type="button" onClick={() => setWho(p)} className={cn("flex h-full w-full flex-col items-center gap-3 rounded-[22px] bg-surface px-3 py-6 text-center transition-[box-shadow,transform] duration-150 hover:ring-2 hover:ring-accent active:scale-[0.97] motion-reduce:active:scale-100", FOCUS)}>
                        <Avatar name={p.name} src={p.photo} size="lg" className="size-20 text-2xl" />
                        <span className="text-lg leading-tight font-semibold break-words">{p.name}</span>
                        <span className={cn("mt-auto inline-flex items-center gap-2 text-base font-medium", STATE[p.state].text)}><span className={cn("size-2.5 rounded-full", STATE[p.state].dot)} aria-hidden="true" />{STATE[p.state].label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : <p className="mt-10 text-lg text-muted">Ajoutez d&apos;abord les membres de votre équipe dans Skydev.</p>}
            <KioskSetup token={token} />
          </>
        ) : (
          <section className="w-full max-w-md" aria-label={`Pointage de ${who.name}`}>
            <button type="button" onClick={reset} className={cn("mb-2 -ml-3 inline-flex min-h-12 items-center gap-2 rounded-full px-3 text-lg font-medium transition-colors duration-150 hover:bg-surface", FOCUS)}><ArrowLeft className="size-6" aria-hidden="true" />Retour à la liste</button>
            <div className="rounded-[22px] bg-surface p-5 text-center sm:p-6">
              {logged?.message ? (
                <div className="py-8" role="status">
                  <span className="mx-auto flex size-24 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-12" strokeWidth={2.5} aria-hidden="true" /></span>
                  <p className="mt-5 text-3xl font-bold tracking-tight">{logged.message}</p>
                  <p className="mt-2 text-lg text-muted">{who.name}, c&apos;est enregistré à {time}.</p>
                  <p className="mt-1 text-lg text-muted">Temps de travail aujourd&apos;hui : {fmtDuration(logged.minutesToday)}</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-3">
                    <Avatar name={who.name} src={who.photo} size="lg" className="size-14 text-lg" />
                    <p className="min-w-0 text-left text-xl leading-tight font-semibold break-words">{who.name}</p>
                  </div>
                  {logged ? (
                    <>
                      <p className="mt-4 text-lg text-muted">Temps de travail aujourd&apos;hui : <b className="font-semibold text-text">{fmtDuration(logged.minutesToday)}</b></p>
                      <div className="mt-5 grid gap-3">
                        {logged.state === "working" ? <Big icon={Coffee} disabled={pending} onClick={() => send("break")}>Commencer ma pause</Big> : logged.state === "break" ? <Big main icon={Play} disabled={pending} onClick={() => send("resume")}>Reprendre le travail</Big> : <Big main icon={LogIn} disabled={pending} onClick={() => send("in")}>Commencer mon service</Big>}
                        {logged.state === "working" || logged.state === "break" ? <Big main={logged.state === "working"} icon={LogOut} disabled={pending} onClick={() => send("out")}>Terminer mon service</Big> : null}
                      </div>
                    </>
                  ) : !who.hasPin ? (
                    <p className="mt-5 text-lg text-balance text-muted">Vous n&apos;avez pas encore de code. Choisissez-le dans votre espace Skydev : Mon compte, puis Code de pointage.</p>
                  ) : (
                    <>
                      <p className={cn("mt-4 min-h-7 text-lg", error ? "font-medium text-danger" : "text-muted")} role={error ? "alert" : undefined}>{error ?? "Saisissez votre code"}</p>
                      <div className="mt-3 flex h-5 items-center justify-center gap-4" role="status" aria-label={`${pin.length} chiffres saisis`}>
                        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <span key={i} className={cn("size-5 rounded-full transition-colors duration-150", i < pin.length ? "bg-accent" : "bg-border-strong/60", pending && "animate-pulse")} />)}
                      </div>
                      <div className="mt-5 grid grid-cols-3 gap-3">
                        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} type="button" onClick={() => press(d)} disabled={pending} className={key}>{d}</button>)}
                        <button type="button" onClick={erase} disabled={pending || !pin} className={key} aria-label="Effacer le dernier chiffre"><Delete className="size-7" aria-hidden="true" /></button>
                        <button type="button" onClick={() => press("0")} disabled={pending} className={key}>0</button>
                        <button type="button" onClick={() => send("status")} disabled={pending || pin.length < 4} className={cn(key, "bg-accent text-accent-foreground hover:bg-accent-hover")} aria-label="Valider"><Check className="size-7" strokeWidth={2.5} aria-hidden="true" /></button>
                      </div>
                    </>
                  )}
                  {error && (logged || !who.hasPin) ? <p className="mt-4 text-lg text-danger" role="alert">{error}</p> : null}
                </>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function Big({ icon: Icon, main, disabled, onClick, children }: { icon: LucideIcon; main?: boolean; disabled: boolean; onClick: () => void; children: string }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={cn("flex min-h-18 items-center justify-center gap-3 rounded-full px-6 text-xl font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-60", main ? "bg-accent text-accent-foreground hover:bg-accent-hover" : "bg-surface-muted hover:bg-border", FOCUS)}><Icon className="size-7" aria-hidden="true" />{children}</button>;
}
