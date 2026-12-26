"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Plus, Repeat, TriangleAlert, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { DAY_SHORT, dayLabel, dayNum, fmtHours, overnight, shiftMinutes } from "@/lib/planning";
import { addMonths, monthGrid } from "@/lib/shifts";
import { claimOffer, closeOffer, createOffers, decideClaim, offerMyShift, withdrawClaim } from "@/server/actions/shifts";
import type { MyShift, OfferView } from "@/server/shifts";

type R = { ok: true; message?: string } | { ok: false; error: string };
type Msg = { ok: boolean; text: string } | null;

export function useRun() {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const run = (key: string, fn: () => Promise<R>, after?: (r: R) => void) => {
    setBusy(key);
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: t("Une erreur est survenue. Réessayez.") }));
      setBusy(null);
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
      after?.(r);
      router.refresh();
    });
  };
  return { msg, setMsg, busy, run };
}
export function Notice({ msg }: { msg: Msg }) {
  const t = useT();
  return msg ? <p className={cn("rounded-xl px-4 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hours = (s: { start: string; end: string }) => `${s.start}–${s.end}${overnight(s.start, s.end) ? " (+1)" : ""}`;

/** Shifts à prendre : le responsable propose et valide, chacun prend, demande ou cherche un remplaçant. */
export function ShiftsBoard({ offers, mine, canManage, today }: { offers: OfferView[]; mine: MyShift[]; canManage: boolean; today: string }) {
  const t = useT();
  const { msg, setMsg, busy, run } = useRun();
  const [form, setForm] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "close" | "swap"; id: string }>(null);
  const waiting = canManage ? offers.flatMap((o) => o.claims.filter((c) => c.status === "pending").map((c) => ({ o, c }))) : [];

  return (
    <div className="space-y-6">
      <Notice msg={msg} />

      {waiting.length ? (
        <Card>
          <CardHeader title={t("À valider")} />
          <ul className="divide-y divide-border">
            {waiting.map(({ o, c }) => (
              <li key={c.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-base font-semibold">{c.name}{o.from ? <span className="font-normal text-muted"> {t("remplace")} {o.from}</span> : null}</p>
                  <p className="text-base text-muted">{cap(dayLabel(o.day))} · <span className="tabular-nums">{hours(o)}</span>{o.label ? ` · ${o.label}` : ""}</p>
                  {c.warnings.map((w) => <p key={w} className="mt-1 flex items-center gap-1.5 text-sm font-medium text-warning"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{t(w)}</p>)}
                </div>
                <div className="flex shrink-0 gap-2 max-sm:*:grow">
                  <Button variant="secondary" icon={<X className="size-4" aria-hidden="true" />} disabled={!!busy} onClick={() => run(`n${c.id}`, () => decideClaim(c.id, false))}>{t("Refuser")}</Button>
                  <Button icon={<Check className="size-4" aria-hidden="true" />} loading={busy === `y${c.id}`} disabled={!!busy || !c.ok} onClick={() => run(`y${c.id}`, () => decideClaim(c.id, true))}>{t("Accepter")}</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t("Shifts proposés")}</h2>
          {canManage ? <Button icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => { setMsg(null); setForm(true); }}>{t("Proposer un shift")}</Button> : null}
        </div>
        {offers.length ? (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {offers.map((o) => {
              const left = o.slots - o.taken;
              const accepted = o.claims.filter((c) => c.status === "accepted");
              return (
                <li key={o.id} className="contents">
                  <Card className="flex flex-col p-5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-base font-semibold">{cap(dayLabel(o.day))}</p>
                      {o.from ? <Badge tone="warning">{t("Remplacement")}</Badge> : left > 0 ? <Badge tone="accent">{left > 1 ? `${left} places` : "1 place"}</Badge> : <Badge tone="success">{t("Complet")}</Badge>}
                    </div>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">{hours(o)}</p>
                    <p className="mt-1 text-base text-muted">{fmtHours(shiftMinutes(o.start, o.end, o.breakMinutes))}{o.breakMinutes ? ` · ${o.breakMinutes} min de pause` : ""}{o.label ? ` · ${o.label}` : ""}</p>
                    {o.from ? <p className="mt-1 text-base">{o.fromMe ? t("Vous cherchez un remplaçant.") : `${o.from} cherche un remplaçant.`}</p> : null}
                    {o.note ? <p className="mt-2 text-base whitespace-pre-line">{o.note}</p> : null}
                    {accepted.length ? <p className="mt-2 text-base"><span className="text-muted">{t("Au planning :")}</span> {accepted.map((c) => c.name).join(", ")}</p> : null}
                    <div className="mt-auto flex flex-wrap gap-2 pt-5 *:grow">
                      {o.fromMe ? null
                        : o.mine === "accepted" ? <p className="flex min-h-12 items-center gap-2 text-base font-medium text-success"><Check className="size-5" aria-hidden="true" />{t("Vous faites ce shift")}</p>
                        : o.mine === "refused" ? <p className="flex min-h-12 items-center text-base text-muted">{t("Votre demande n'a pas été retenue.")}</p>
                        : o.mine === "pending" ? <Button variant="secondary" loading={busy === o.id} onClick={() => run(o.id, () => withdrawClaim(o.id))}>{t("Retirer ma demande")}</Button>
                        : left <= 0 ? null
                        : o.blocked ? <p className="flex min-h-12 items-center text-base text-muted">{t(o.blocked)}</p>
                        : <Button variant={canManage ? "secondary" : "primary"} loading={busy === o.id} disabled={!!busy} onClick={() => run(o.id, () => claimOffer(o.id))}>{t(o.autoAccept || canManage ? "Je prends ce shift" : "Demander ce shift")}</Button>}
                      {canManage || o.fromMe ? <Button variant="ghost" disabled={!!busy} onClick={() => setConfirm({ kind: "close", id: o.id })}>{t("Retirer")}</Button> : null}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        ) : <Card><EmptyState icon={<CalendarClock />} title={t("Aucun shift à prendre")} description={canManage ? t("Proposez un shift : toute l'équipe reçoit une notification et peut le prendre.") : t("Vous recevrez une notification dès qu'un shift est proposé.")} /></Card>}
      </section>

      {mine.length ? (
        <Card>
          <CardHeader title={t("Mes prochains shifts")} />
          <ul className="divide-y divide-border">
            {mine.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-base"><span className="font-semibold">{cap(dayLabel(s.day))}</span><span className="text-muted"> · <span className="tabular-nums">{hours(s)}</span>{s.label ? ` · ${s.label}` : ""}</span></p>
                {s.offered ? <Badge tone="warning">{t("Remplaçant recherché")}</Badge> : <Button variant="secondary" className="shrink-0" icon={<Repeat className="size-4" aria-hidden="true" />} disabled={!!busy} onClick={() => setConfirm({ kind: "swap", id: s.id })}>{t("Chercher un remplaçant")}</Button>}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {form ? <OfferForm today={today} onClose={() => setForm(false)} onDone={(m) => { setForm(false); setMsg({ ok: true, text: m }); }} /> : null}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === "swap" ? t("Chercher un remplaçant ?") : t("Retirer ce shift ?")}
        confirmLabel={confirm?.kind === "swap" ? t("Prévenir l'équipe") : t("Retirer")}
        danger={confirm?.kind === "close"}
        loading={!!busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => { const c = confirm!; run(c.id, () => (c.kind === "swap" ? offerMyShift(c.id) : closeOffer(c.id)), () => setConfirm(null)); }}
      >
        {confirm?.kind === "swap" ? t("Votre équipe reçoit une notification. Ce shift reste le vôtre jusqu'à ce que votre responsable valide un remplaçant.") : t("Il ne sera plus proposé. Les personnes déjà acceptées restent au planning.")}
      </ConfirmDialog>
    </div>
  );
}

const PRESETS = [["Matin", "08:00", "12:00"], ["Midi", "11:00", "15:00"], ["Journée", "09:00", "17:00"], ["Soir", "18:00", "23:00"]] as const;

function OfferForm({ today, onClose, onDone }: { today: string; onClose: () => void; onDone: (message: string) => void }) {
  const t = useT();
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [f, setF] = useState({ days: [] as string[], start: "18:00", end: "23:00", pause: "0", slots: "1", label: "", note: "", auto: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const submit = () =>
    start(async () => {
      const r = await createOffers({ days: f.days, start: f.start, end: f.end, breakMinutes: Number(f.pause) || 0, label: f.label, note: f.note, slots: Number(f.slots) || 0, autoAccept: f.auto }).catch(() => ({ ok: false as const, error: t("Une erreur est survenue. Réessayez.") }));
      if (!r.ok) return setError(r.error);
      onDone(r.message ?? "");
      router.refresh();
    });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="offer-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); submit(); }} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl">
        <h2 id="offer-title" className="text-xl font-semibold">{t("Proposer un shift")}</h2>
        <p className="mt-1 text-base text-muted">{t("Choisissez un ou plusieurs jours.")}</p>
        <MonthPicker month={month} setMonth={setMonth} min={today} className="mt-4">
          {(d) => {
            const on = f.days.includes(d);
            return <button key={d} type="button" aria-pressed={on} aria-label={dayLabel(d)} disabled={d < today} onClick={() => set({ days: on ? f.days.filter((x) => x !== d) : [...f.days, d] })} className={cn("flex h-11 items-center justify-center rounded-xl text-base tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30", on ? "bg-accent font-semibold text-accent-foreground" : "enabled:hover:bg-surface-muted", d === today && !on && "font-semibold text-accent")}>{dayNum(d)}</button>;
          }}
        </MonthPicker>
        <div className="mt-5 flex flex-wrap gap-2">
          {PRESETS.map(([l, a, b]) => <button key={l} type="button" onClick={() => set({ start: a, end: b })} className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent", f.start === a && f.end === b ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border hover:border-border-strong")}>{t(l)}</button>)}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label={t("Début")} htmlFor="of-start"><Input id="of-start" type="time" required value={f.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label={t("Fin")} htmlFor="of-end"><Input id="of-end" type="time" required value={f.end} onChange={(e) => set({ end: e.target.value })} /></Field>
          <Field label={t("Pause (min)")} htmlFor="of-pause"><Input id="of-pause" type="number" min={0} max={600} step={5} value={f.pause} onChange={(e) => set({ pause: e.target.value })} /></Field>
          <Field label={t("Places")} htmlFor="of-slots"><Input id="of-slots" type="number" min={1} max={50} required value={f.slots} onChange={(e) => set({ slots: e.target.value })} /></Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label={t("Poste ou lieu (facultatif)")} htmlFor="of-label"><Input id="of-label" maxLength={60} placeholder={t("Caisse, cuisine, chantier…").replace("…", "")} value={f.label} onChange={(e) => set({ label: e.target.value })} /></Field>
          <Field label={t("Informations (facultatif)")} htmlFor="of-note"><Input id="of-note" maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        </div>
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-muted p-4">
          <input type="checkbox" checked={f.auto} onChange={(e) => set({ auto: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" />
          <span><span className="block text-base font-medium">{t("Premier arrivé, premier servi")}</span><span className="block text-sm text-muted">{t("Le shift est confirmé automatiquement, sans votre validation.")}</span></span>
        </label>
        {error ? <p className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-base text-danger" role="alert">{t(error)}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending} disabled={!f.days.length}>{f.days.length > 1 ? `Proposer ${f.days.length} shifts` : t("Proposer")}</Button>
        </div>
      </form>
    </div>
  );
}

/** Mois cliquable, commun au formulaire et aux disponibilités. */
export function MonthPicker({ month, setMonth, min, children, className, onWeekday }: { month: string; setMonth: (m: string) => void; min: string; children: (day: string) => React.ReactNode; className?: string; onWeekday?: (days: string[], name: string) => void }) {
  const t = useT();
  const { lead, days } = monthGrid(month);
  const title = cap(new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`)));
  const nav = "flex size-11 items-center justify-center rounded-full text-xl text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30";
  return (
    <div className={className}>
      <div className="flex items-center justify-between">
        <button type="button" className={nav} aria-label={t("Mois précédent")} disabled={month <= min.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))}>‹</button>
        <p className="text-base font-semibold" aria-live="polite">{title}</p>
        <button type="button" className={nav} aria-label={t("Mois suivant")} onClick={() => setMonth(addMonths(month, 1))}>›</button>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1.5">
        {DAY_SHORT.map((n, i) => {
          const same = days.filter((d, k) => (k + lead) % 7 === i && d >= min);
          return onWeekday ? <button key={n} type="button" disabled={!same.length} title={t("Appliquer à tout le mois")} onClick={() => onWeekday(same, n)} className="flex h-11 items-center justify-center rounded-xl text-sm font-semibold text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30">{t(n)}</button> : <span key={n} className="flex h-8 items-center justify-center text-sm text-muted">{t(n)}</span>;
        })}
        {Array.from({ length: lead }, (_, i) => <span key={`v${i}`} />)}
        {days.map(children)}
      </div>
    </div>
  );
}
