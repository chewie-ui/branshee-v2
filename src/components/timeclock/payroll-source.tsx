"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/app-locale";
import { Card } from "@/components/ui/card";
import { setPayrollFromClock } from "@/server/actions/timeclock";

/** Paie : heures reprises du Planning ou du Pointage. */
export function PayrollSource({ fromClock, closed }: { fromClock: boolean; closed: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choose = (on: boolean) =>
    start(async () => {
      const r = await setPayrollFromClock(on);
      if (!r.ok) return setError(r.error);
      setError(null);
      router.refresh();
    });
  const opt = (on: boolean, label: string, hint: string) => (
    <label className={`flex flex-1 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${fromClock === on ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-muted"}`}>
      <input type="radio" name="payroll-source" className="mt-1 accent-[var(--color-accent)]" checked={fromClock === on} disabled={pending || closed} onChange={() => choose(on)} />
      <span>
        <span className="block text-sm font-medium">{t(label)}</span>
        <span className="block text-xs text-muted">{t(hint)}</span>
      </span>
    </label>
  );
  return (
    <Card className="mb-4 p-4">
      <p className="text-sm font-medium">{t("Heures prises en compte")}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        {opt(false, "Heures du Planning", "Ce qui était prévu dans le planning.")}
        {opt(true, "Heures pointées", "Les heures réellement pointées (arrivée, pauses, départ).")}
      </div>
      {closed ? <p className="mt-2 text-xs text-muted">{t("Mois validé : les heures sont figées.")}</p> : null}
      {error ? <p className="mt-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
    </Card>
  );
}
