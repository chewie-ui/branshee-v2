"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Mail, MessageCircle, Timer, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { LATE_CHOICES, spreadLate } from "@/lib/late";
import { loadLateDay, sendLate } from "@/server/actions/late";
import type { LateDay, LateSent } from "@/server/late";

const plus = (time: string, n: number) => { const m = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + n) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** « J'ai du retard » : on choisit les minutes, les clients suivants sont prévenus. */
export function LateButton({ team, start, late }: { team: { id: string; name: string }[]; start: string; /** Retard déjà annoncé aujourd'hui. */ late: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" icon={<Timer className={cn("size-4", late && "text-warning")} aria-hidden="true" />} onClick={() => setOpen(true)}>{late ? t("Retard annoncé") : t("J'ai du retard")}</Button>
      {open ? <LateDialog team={team} start={start} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function LateDialog({ team, start, onClose }: { team: { id: string; name: string }[]; start: string; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [member, setMember] = useState(start);
  const [day, setDay] = useState<LateDay | null | undefined>(undefined);
  const [minutes, setMinutes] = useState(15);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [sent, setSent] = useState<LateSent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const load = useCallback(async (id: string) => {
    const d = await loadLateDay(id).catch(() => null);
    setDay(d); setOff(new Set(d?.clients.filter((c) => c.started).map((c) => c.id)));
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture à l'ouverture et au changement de personne
  useEffect(() => { void load(member); }, [load, member]);
  useEffect(() => { box.current?.focus(); const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const on = useMemo(() => day?.clients.filter((c) => !off.has(c.id)) ?? [], [day, off]);
  const delays = useMemo(() => spreadLate(on, minutes), [on, minutes]);
  const told = !!day?.clients.some((c) => c.told);
  const count = on.filter((c) => (delays.get(c.id) ?? 0) !== c.told).length;
  const send = (n: number) => go(async () => {
    setError(null);
    const r = await sendLate(member, on.map((c) => c.id), n).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." }));
    if (r.ok) { setSent(r.sent); router.refresh(); } else setError(r.error);
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="late-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div ref={box} tabIndex={-1} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl outline-none sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <h2 id="late-title" className="flex-1 text-xl font-semibold">{sent ? t("C'est annoncé") : t("J'ai du retard")}</h2>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
        </div>
        {sent ? (
          <>
            <p className="mt-1 text-sm text-muted">{sent.some((x) => x.byEmail) ? t("Les e-mails sont partis. Pour être sûr que le message soit lu à temps, envoyez-le aussi par WhatsApp : il est déjà écrit.") : t("Envoyez le message par WhatsApp : il est déjà écrit.")}</p>
            <ul className="mt-4 divide-y divide-border">
              {sent.map((s) => (
                <li key={s.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{s.name}</span><span className="flex items-center gap-1.5 text-sm text-muted">{s.byEmail ? <><Mail className="size-3.5" aria-hidden="true" />{t("Prévenu par e-mail")}</> : s.whatsapp ? t("Pas d'e-mail : utilisez WhatsApp") : t("Ni e-mail ni téléphone")}</span></span>
                  {s.whatsapp ? <a href={s.whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><MessageCircle className="size-4" aria-hidden="true" />WhatsApp</a> : null}
                </li>
              ))}
            </ul>
            <Button type="button" className="mt-5 w-full" onClick={onClose}>{t("Terminé")}</Button>
          </>
        ) : (
          <>
            {team.length > 1 ? (
              <label className="mt-4 block text-sm font-medium">{t("Qui a du retard ?")}
                <select value={member} onChange={(e) => { setDay(undefined); setMember(e.target.value); }} className="mt-1.5 h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-base">{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              </label>
            ) : null}
            <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label={t("Retard en minutes")}>
              {LATE_CHOICES.map((n) => <button key={n} type="button" aria-pressed={minutes === n} onClick={() => setMinutes(n)} className={cn("min-h-14 rounded-2xl text-lg font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", minutes === n ? "bg-accent text-accent-foreground" : "bg-surface-muted hover:bg-border")}>{n === 60 ? "1 h" : `${n} min`}</button>)}
            </div>
            {day === undefined ? <div className="mt-5 h-28 animate-pulse rounded-2xl bg-surface-muted" /> : !day?.clients.length ? <p className="mt-5 rounded-2xl bg-surface-muted p-5 text-center text-sm text-muted">{t("Plus aucun rendez-vous confirmé aujourd'hui.")}</p> : (
              <ul className="mt-5 divide-y divide-border">
                {day.clients.map((c) => {
                  const picked = !off.has(c.id), n = picked ? (delays.get(c.id) ?? 0) : c.told;
                  return (
                    <li key={c.id}>
                      <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                        <input type="checkbox" checked={picked} onChange={() => setOff((v) => { const s = new Set(v); if (s.has(c.id)) s.delete(c.id); else s.add(c.id); return s; })} className="size-5 shrink-0 accent-(--accent)" />
                        <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{c.name}</span><span className="block text-sm text-muted">{c.started ? t("Son heure est passée : déjà là ?") : c.service}</span></span>
                        <span className="shrink-0 text-right tabular-nums">{picked && n ? <><span className="block text-sm text-muted line-through">{c.time}</span><span className="block font-semibold">{t("vers {time}", { time: plus(c.time, n) })}</span></> : <><span className="block font-semibold">{c.time}</span>{picked ? <span className="flex items-center gap-1 text-sm text-success"><Check className="size-3.5" aria-hidden="true" />{t("à l'heure")}</span> : null}</>}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {error ? <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
            <Button type="button" className="mt-5 w-full" loading={pending} disabled={!count} onClick={() => send(minutes)}>{count > 1 ? t("Prévenir {n} clients", { n: count }) : t("Prévenir le client")}</Button>
            {told ? <Button type="button" variant="secondary" className="mt-2 w-full" disabled={pending} onClick={() => send(0)}>{t("Finalement, je suis à l'heure")}</Button> : null}
            <p className="mt-3 text-center text-sm text-muted">{t("Les heures de votre agenda ne changent pas.")}</p>
          </>
        )}
      </div>
    </div>
  );
}
