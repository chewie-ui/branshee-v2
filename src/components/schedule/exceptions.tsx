"use client";

import { useState, useTransition } from "react";
import { CalendarOff, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DateRangePicker } from "@/components/ui/date-range";
import { Field, Input } from "@/components/ui/field";
import type { DateRange } from "@/lib/calendar-grid";
import { addException, deleteException } from "@/server/actions/schedule";
import { useT } from "@/components/app-locale";

export type ExceptionRow = { id: string; date: string; label: string; who: string; isClosed: boolean; hours: string | null; reason: string | null; canDelete: boolean };

const pill = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-medium transition-colors ${on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border bg-surface text-muted hover:text-text"}`;

export function ExceptionForm({ targets, today, marked }: { targets: { value: string; label: string }[]; today: string; /** Jours qui ont déjà un congé. */ marked: string[] }) {
  const t = useT();
  const [type, setType] = useState<"closed" | "hours">("closed");
  // Plusieurs personnes à la fois (ex. formation de deux kinés) ; « Tout l'établissement » est exclusif.
  const [who, setWho] = useState<string[]>([targets[0]?.value ?? ""]);
  const toggleWho = (v: string) =>
    setWho((cur) => (v === "" ? [""] : cur.includes(v) ? (cur.filter((x) => x !== v).length ? cur.filter((x) => x !== v) : cur) : [...cur.filter((x) => x !== ""), v]));
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    setOk(false);
    if (!range.from) return setError(t("Choisissez d'abord les dates."));
    const input = Object.fromEntries(["start", "end", "reason"].map((k) => [k, String(formData.get(k) ?? "")]));
    input.memberIds = who.join(",");
    Object.assign(input, range, { type });
    start(async () => {
      const res = await addException(input);
      if (res.ok) { setOk(true); setRange({ from: "", to: "" }); }
      else setError(res.error);
    });
  }

  return (
    <form action={submit} className="space-y-4 p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {targets.length > 1 ? (
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-sm font-medium">{t("Pour qui")}</legend>
            <div className="flex flex-wrap gap-2">
              {targets.map((tp) => (
                <button key={tp.value || "all"} type="button" aria-pressed={who.includes(tp.value)} onClick={() => toggleWho(tp.value)} className={pill(who.includes(tp.value))}>
                  {t(tp.label)}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">Type</legend>
          <div className="flex flex-wrap gap-2">
            {([["closed", "Fermé / congé"], ["hours", "Horaires spéciaux"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)} className={pill(type === v)}>{t(label)}</button>)}
          </div>
        </fieldset>
        <Field label="Dates" htmlFor="ex-dates" className="sm:col-span-2">
          <DateRangePicker id="ex-dates" value={range} onChange={(r) => { setRange(r); setOk(false); setError(null); }} today={today} min={today} marked={marked} />
        </Field>
        {type === "hours" ? (
          <>
            <Field label={t("Ouvert de")} htmlFor="ex-start">
              <Input id="ex-start" name="start" type="time" step={300} defaultValue="09:00" />
            </Field>
            <Field label="à" htmlFor="ex-end">
              <Input id="ex-end" name="end" type="time" step={300} defaultValue="13:00" />
            </Field>
          </>
        ) : null}
        <Field label="Motif" htmlFor="ex-reason" hint={t("Facultatif, visible uniquement par l'équipe.")} className="sm:col-span-2">
          <Input id="ex-reason" name="reason" placeholder={t("Vacances, formation, jour férié…")} maxLength={120} />
        </Field>
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        {error ? <p className="text-sm text-danger sm:mr-auto" role="alert">{error}</p> : ok ? <p className="text-sm text-success sm:mr-auto" role="status">Ajouté.</p> : null}
        <Button type="submit" loading={pending}>
          {t("Ajouter")}
        </Button>
      </div>
    </form>
  );
}

export function ExceptionList({ rows }: { rows: ExceptionRow[] }) {
  const t = useT();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();
  if (rows.length === 0) {
    return <EmptyState icon={<CalendarOff />} title={t("Aucun congé ni fermeture prévu")} description={t("Ajoutez vos vacances, jours fériés ou horaires exceptionnels : les créneaux concernés ne seront plus proposés.")} />;
  }
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-4 px-5 py-3">
          <div className="w-28 shrink-0 text-sm font-medium">{t(r.label)}</div>
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              {r.isClosed ? <Badge tone="danger">Fermé</Badge> : <Badge tone="warning">{r.hours}</Badge>}
              <span className="text-muted">{r.who}</span>
            </p>
            {r.reason ? <p className="mt-0.5 break-words text-muted">{r.reason}</p> : null}
          </div>
          {r.canDelete ? (
            <button
              type="button"
              disabled={pendingId === r.id}
              onClick={() => {
                setPendingId(r.id);
                start(async () => {
                  await deleteException(r.id);
                  setPendingId(null);
                });
              }}
              className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger disabled:opacity-50"
              aria-label={`Supprimer l'exception du ${r.label}`}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
