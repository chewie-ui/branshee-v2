"use client";

import { useState, useTransition } from "react";
import { CalendarClock, CalendarRange, CheckCheck, CircleAlert, CircleDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";
import { bucketOf, type Bucket } from "@/lib/todos";
import { clearLate } from "@/server/actions/todos";

export type SummaryFilter = "late" | "today" | "week" | "none" | "done" | null;
const inFilter = (b: Bucket, f: SummaryFilter) => f === null || b === f;
export const matches = (due: string | null, today: string, f: SummaryFilter) => inFilter(bucketOf(due, today), f);

const TILES = [
  { k: "late", label: "En retard", icon: CircleAlert },
  { k: "today", label: "Aujourd'hui", icon: CalendarClock },
  { k: "week", label: "7 prochains jours", icon: CalendarRange },
  { k: "none", label: "Sans date", icon: CircleDashed },
  { k: "done", label: "Terminées (7 jours)", icon: CheckCheck },
] as const;

/** Résumé en cinq chiffres. Un clic filtre la page, un second clic l'enlève. */
export function TodoSummary({ dues, today, done, filter, onFilter }: { dues: (string | null)[]; today: string; done: number; filter: SummaryFilter; onFilter: (f: SummaryFilter) => void }) {
  const t = useT();
  const n = { late: 0, today: 0, week: 0, later: 0, none: 0, done };
  for (const d of dues) n[bucketOf(d, today)]++;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3 sky:max-sm:grid-cols-3" role="group" aria-label={t("Résumé")}>
      {TILES.map(({ k, label, icon: Icon }) => {
        const on = filter === k, alert = k === "late" && n.late > 0;
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onFilter(on ? null : k)}
            className={cn("rounded-xl border bg-surface p-3 text-left transition-colors last:col-span-2 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-4 sm:last:col-span-1", (k === "none" || k === "done") && "sky:max-sm:hidden", on ? "border-accent ring-1 ring-accent" : "border-border")}
          >
            <span className={cn("flex items-center gap-1.5 text-xs", alert ? "text-danger" : "text-muted")}><Icon className="size-4 shrink-0 sky:max-sm:hidden" aria-hidden="true" /><span className="truncate">{k === "week" ? <><span className="sky:max-sm:hidden">{t(label)}</span><span className="hidden sky:max-sm:inline">{t("7 jours")}</span></> : t(label)}</span></span>
            <span className={cn("mt-1 block text-2xl font-semibold tabular-nums", alert && "text-danger")}>{n[k]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Mes tâches en retard : les remettre à aujourd'hui ou leur retirer la date, d'un clic. */
export function LateBar({ count }: { count: number }) {
  const t = useT();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<"today" | "none" | null>(null);
  const [pending, start] = useTransition();
  if (!count) return null;
  const go = (to: "today" | "none") => {
    setBusy(to);
    start(async () => {
      const r = await clearLate(to).catch(() => ({ ok: false as const, error: "Action impossible." }));
      setErr(r.ok ? null : r.error);
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-3 sm:px-4">
      <p className="min-w-0 flex-1 basis-56 text-sm">{count === 1 ? t("Une de vos tâches est en retard.") : `${count} ${t("de vos tâches sont en retard.")}`}</p>
      <Button size="sm" className="h-10 sm:h-8" loading={pending && busy === "today"} disabled={pending} onClick={() => go("today")}>{t("Passer à aujourd'hui")}</Button>
      <Button size="sm" className="h-10 sm:h-8" variant="secondary" loading={pending && busy === "none"} disabled={pending} onClick={() => go("none")}>{t("Retirer la date")}</Button>
      {err ? <p className="w-full text-sm text-danger" role="alert">{t(err)}</p> : null}
    </div>
  );
}
