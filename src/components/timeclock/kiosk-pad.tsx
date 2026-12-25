"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Coffee, Delete, LogIn, LogOut, Play } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { fmtDuration } from "@/lib/timeclock";
import { kioskClock } from "@/server/actions/clock-kiosk";

type Person = { id: string; name: string; photo: string | null; hasPin: boolean; state: "off" | "working" | "break" };
type Logged = { name: string; state: "off" | "working" | "break" | "done"; minutesToday: number; message?: string };

/** Borne de pointage : on touche son nom, on tape son code, on pointe. Revient seule à la liste. */
export function KioskPad({ token, businessName, people }: { token: string; businessName: string; people: Person[] }) {
  const router = useRouter();
  const [who, setWho] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [logged, setLogged] = useState<Logged | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 10000);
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

  function reset() {
    setWho(null);
    setPin("");
    setLogged(null);
    setError(null);
    router.refresh();
  }
  const send = (action: "status" | "in" | "break" | "resume" | "out", code = pin) =>
    start(async () => {
      if (!who) return;
      const r = await kioskClock(token, who.id, code, action);
      if (!r.ok) { setError(r.error); setPin(""); if (action !== "status") setLogged(null); return; }
      setError(null);
      setLogged({ name: r.name, state: r.state, minutesToday: r.minutesToday, message: r.message });
    });
  const press = (d: string) => {
    if (pending || logged) return;
    const next = (pin + d).slice(0, 6);
    setPin(next);
    setError(null);
    if (next.length === 4 || next.length === 6) send("status", next);
  };

  const time = new Intl.DateTimeFormat("fr-BE", { hour: "2-digit", minute: "2-digit" }).format(clock);
  const date = new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long" }).format(clock);

  return (
    <main className="min-h-dvh bg-background px-4 py-6 sm:px-8">
      <header className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{businessName}</p>
          <h1 className="text-2xl font-semibold">Pointage</h1>
        </div>
        <div className="text-right">
          <p className="text-4xl font-semibold tabular-nums">{time}</p>
          <p className="text-sm capitalize text-muted">{date}</p>
        </div>
      </header>

      {!who ? (
        <section className="mx-auto mt-8 max-w-5xl" aria-label="Choisissez votre nom">
          <p className="mb-4 text-lg">Touchez votre nom</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {people.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setWho(p)} className="flex min-h-24 w-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-border">
                  <Avatar name={p.name} src={p.photo} size="lg" />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-medium">{p.name}</span>
                    <span className={cn("mt-1 inline-flex items-center gap-1.5 text-xs", p.state === "working" ? "text-success" : p.state === "break" ? "text-warning" : "text-muted")}>
                      <span className={cn("size-2 rounded-full", p.state === "working" ? "bg-success" : p.state === "break" ? "bg-warning" : "bg-border-strong")} aria-hidden="true" />
                      {p.state === "working" ? "En service" : p.state === "break" ? "En pause" : "Pas en service"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!people.length ? <p className="text-muted">Aucun membre dans l&apos;équipe.</p> : null}
        </section>
      ) : (
        <section className="mx-auto mt-8 max-w-md" aria-label={`Pointage de ${who.name}`}>
          <button type="button" onClick={reset} className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
            <ArrowLeft className="size-5" aria-hidden="true" /> Retour à la liste
          </button>
          <div className="rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
            <Avatar name={who.name} src={who.photo} size="lg" className="mx-auto" />
            <p className="mt-3 text-xl font-semibold">{who.name}</p>

            {!logged ? (
              <>
                {!who.hasPin ? (
                  <p className="mt-4 text-sm text-muted">Pas encore de code. Choisissez-le dans votre compte Skydev : Mon compte › Code de pointage.</p>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-muted">Saisissez votre code</p>
                    <div className="mt-4 flex justify-center gap-3" aria-live="polite" aria-label={`${pin.length} chiffres tapés`}>
                      {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
                        <span key={i} className={cn("size-4 rounded-full border-2", i < pin.length ? "border-accent bg-accent" : "border-border-strong")} />
                      ))}
                    </div>
                    <div className="mt-6 grid grid-cols-3 gap-3">
                      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                        <button key={d} type="button" onClick={() => press(d)} disabled={pending} className="h-16 rounded-xl border border-border bg-surface text-2xl font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent active:bg-border disabled:opacity-50">{d}</button>
                      ))}
                      <button type="button" onClick={() => { setPin(pin.slice(0, -1)); setError(null); }} className="flex h-16 items-center justify-center rounded-xl text-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent" aria-label="Effacer"><Delete className="size-6" aria-hidden="true" /></button>
                      <button type="button" onClick={() => press("0")} disabled={pending} className="h-16 rounded-xl border border-border bg-surface text-2xl font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent active:bg-border disabled:opacity-50">0</button>
                      <button type="button" onClick={() => pin.length >= 4 && send("status")} disabled={pending || pin.length < 4} className="h-16 rounded-xl bg-accent text-base font-medium text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40">OK</button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted">Aujourd&apos;hui : {fmtDuration(logged.minutesToday)}</p>
                {logged.message ? (
                  <p className="mt-6 text-2xl font-semibold text-success" role="status">{logged.message}</p>
                ) : (
                  <div className="mt-6 grid gap-3">
                    {logged.state === "working" ? (
                      <>
                        <Button variant="secondary" className="h-16 text-lg" icon={<Coffee className="size-6" aria-hidden="true" />} loading={pending} onClick={() => send("break")}>Commencer une pause</Button>
                        <Button variant="danger" className="h-16 text-lg" icon={<LogOut className="size-6" aria-hidden="true" />} loading={pending} onClick={() => send("out")}>Fin de service</Button>
                      </>
                    ) : logged.state === "break" ? (
                      <>
                        <Button className="h-16 text-lg" icon={<Play className="size-6" aria-hidden="true" />} loading={pending} onClick={() => send("resume")}>Reprendre le travail</Button>
                        <Button variant="danger" className="h-16 text-lg" icon={<LogOut className="size-6" aria-hidden="true" />} loading={pending} onClick={() => send("out")}>Fin de service</Button>
                      </>
                    ) : (
                      <Button className="h-16 text-lg" icon={<LogIn className="size-6" aria-hidden="true" />} loading={pending} onClick={() => send("in")}>Commencer mon service</Button>
                    )}
                  </div>
                )}
              </>
            )}
            {error ? <p className="mt-4 text-sm text-danger" role="alert">{error}</p> : null}
          </div>
        </section>
      )}
    </main>
  );
}
