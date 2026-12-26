"use client";

import { useState } from "react";
import { useT } from "@/components/app-locale";
import { Notice, useRun } from "@/components/planning/shifts-board";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { fmtHours } from "@/lib/planning";
import { STUDENT_HOURS } from "@/lib/shifts";
import { setHoursElsewhere, setStudent } from "@/server/actions/shifts";
import type { StudentHours } from "@/server/shifts";

/** Le compteur d'un étudiant : ses heures ici, celles faites ailleurs, et ce qu'il reste. */
export function StudentCard({ s, year, me = false }: { s: StudentHours; year: number; me?: boolean }) {
  const t = useT();
  const { msg, busy, run } = useRun();
  const [v, setV] = useState(String(s.elsewhere));
  const used = s.minutes + s.elsewhere * 60;
  const pct = Math.min(100, (used / (STUDENT_HOURS * 60)) * 100);
  return (
    <Card className="p-5">
      <p className="text-base font-semibold">{me ? `${t("Mes heures étudiant")} ${year}` : s.name}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{s.left >= 0 ? `${fmtHours(s.left)} restantes` : `${fmtHours(-s.left)} de trop`}</p>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-muted" role="img" aria-label={`${fmtHours(used)} sur ${STUDENT_HOURS} h`}><div className={cn("h-full rounded-full", s.left < 0 ? "bg-danger" : pct > 85 ? "bg-warning" : "bg-success")} style={{ width: `${pct}%` }} /></div>
      <p className="mt-2 text-base text-muted tabular-nums">{fmtHours(s.minutes)} au planning + {s.elsewhere} h ailleurs, sur {STUDENT_HOURS} h</p>
      <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); run("h", () => setHoursElsewhere(s.id, Math.round(Number(v) || 0))); }}>
        <Field label={t("Heures faites chez d'autres employeurs")} htmlFor={`st-${s.id}`} className="grow"><Input id={`st-${s.id}`} type="number" min={0} max={3000} value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <Button type="submit" variant="secondary" loading={busy === "h"} disabled={v === String(s.elsewhere)}>{t("Enregistrer")}</Button>
      </form>
      {msg ? <div className="mt-3"><Notice msg={msg} /></div> : null}
    </Card>
  );
}

export function StudentsBoard({ team, students, year }: { team: { id: string; name: string; student: string | null }[]; students: StudentHours[]; year: number }) {
  const t = useT();
  const { msg, busy, run } = useRun();
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const toggle = (id: string, on: boolean) => {
    setLocal((l) => ({ ...l, [id]: on }));
    run(id, () => setStudent(id, on), (r) => { if (!r.ok) setLocal((l) => ({ ...l, [id]: !on })); });
  };
  return (
    <div className="space-y-6">
      <Notice msg={msg} />
      {students.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{students.map((s) => <StudentCard key={`${s.id}${s.elsewhere}`} s={s} year={year} />)}</div> : null}
      <Card>
        <CardHeader title={t("Qui est étudiant ?")} />
        <ul className="divide-y divide-border">
          {team.map((m) => (
            <li key={m.id}><label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3 text-base transition-colors hover:bg-surface-muted"><span className="font-medium">{m.name}</span><input type="checkbox" checked={local[m.id] ?? !!m.student} disabled={!!busy} onChange={(e) => toggle(m.id, e.target.checked)} className="size-5 accent-[var(--color-accent)]" /></label></li>
          ))}
        </ul>
      </Card>
      <p className="text-base text-muted">{t("Ce compteur additionne les horaires du planning de l'année. Le solde officiel, tous employeurs confondus, est celui de")} <a className="font-medium text-accent underline underline-offset-2" href="https://www.studentatwork.be" target="_blank" rel="noopener noreferrer">Student@work</a>.</p>
    </div>
  );
}
