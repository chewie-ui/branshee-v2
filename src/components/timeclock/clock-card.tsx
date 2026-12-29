"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coffee, LogIn, LogOut, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/components/app-locale";
import { dayLabel } from "@/lib/planning";
import { dayIn, breakMinutes, clockState, fmtDuration, timeIn, workedMinutes } from "@/lib/timeclock";
import { clockIn, clockOut, endBreak, startBreak } from "@/server/actions/timeclock";
import type { ClockEntry } from "@/server/timeclock";

/** Grand bouton de pointage de la personne connectée : arrivée, pause, reprise, départ. */
export function ClockCard({ open, entries, shift, tz }: { open: ClockEntry | null; entries: ClockEntry[]; shift: { start: string; end: string; label: string | null } | null; tz: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  const state = clockState(open);
  const doneToday = entries.filter((e) => e.clockOut);
  const total = entries.reduce((a, e) => a + workedMinutes(e, now), 0);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.message ?? "" } : { ok: false, text: r.error ?? "Erreur." });
      router.refresh();
    });

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{t("Mon pointage")}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums" aria-live="polite">{fmtDuration(total)}</p>
          <p className="mt-1 text-sm text-muted">
            {shift ? `${t("Prévu aujourd'hui")} : ${shift.start}–${shift.end}${shift.label ? ` · ${shift.label}` : ""}` : t("Aucun horaire prévu aujourd'hui.")}
          </p>
        </div>
        {state === "working" ? <Badge tone="success">{t("En service")}</Badge> : state === "break" ? <Badge tone="warning">{t("En pause")}</Badge> : doneToday.length ? <Badge>{t("Service terminé")}</Badge> : <Badge>{t("Pas encore pointé")}</Badge>}
      </div>

      {open ? (
        <p className="mt-4 text-sm">
          {dayIn(tz, new Date(open.clockIn)) !== dayIn(tz) ? <strong className="block text-base text-warning">{t("Service non terminé du {d}. Un responsable peut corriger l'heure de départ.", { d: dayLabel(dayIn(tz, new Date(open.clockIn))) })}</strong> : null}{t("Arrivée à")} <strong>{timeIn(tz, open.clockIn)}</strong>
          {open.breaks.length ? <> · {t("pauses")} : {fmtDuration(breakMinutes(open.breaks, now))}</> : null}
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,16.5rem),1fr))] gap-3">
        {state === "working" ? (
          <>
            <Button variant="secondary" className="h-14 text-base" icon={<Coffee className="size-5" aria-hidden="true" />} loading={pending} onClick={() => run(startBreak)}>{t("Commencer une pause")}</Button>
            <Button variant="danger" className="h-14 text-base" icon={<LogOut className="size-5" aria-hidden="true" />} loading={pending} onClick={() => run(clockOut)}>{t("Fin de service")}</Button>
          </>
        ) : state === "break" ? (
          <>
            <Button className="h-14 text-base" icon={<Play className="size-5" aria-hidden="true" />} loading={pending} onClick={() => run(endBreak)}>{t("Reprendre le travail")}</Button>
            <Button variant="danger" className="h-14 text-base" icon={<LogOut className="size-5" aria-hidden="true" />} loading={pending} onClick={() => run(clockOut)}>{t("Fin de service")}</Button>
          </>
        ) : (
          <Button className="h-14 text-base" icon={<LogIn className="size-5" aria-hidden="true" />} loading={pending} onClick={() => run(clockIn)}>{doneToday.length ? t("Reprendre un service") : t("Commencer mon service")}</Button>
        )}
      </div>

      {msg ? <p className={msg.ok ? "mt-3 text-sm text-success" : "mt-3 text-sm text-danger"} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {doneToday.length ? (
        <ul className="mt-5 space-y-1 border-t border-border pt-4 text-sm text-muted">
          {doneToday.map((e) => (
            <li key={e.id} className="flex justify-between gap-3">
              <span>{timeIn(tz, e.clockIn)} → {e.clockOut ? timeIn(tz, e.clockOut) : "…"}</span>
              <span className="tabular-nums">{fmtDuration(workedMinutes(e, now))}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
