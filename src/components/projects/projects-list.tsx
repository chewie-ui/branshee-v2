"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, FolderKanban, Lock, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { PROJECT_STATUS, colorClass, fmtMinutes, timeValue } from "@/lib/projects";
import type { ProjectCard } from "@/server/projects";
import { ProjectDialog, type CustomerOption } from "./project-form";
import { useT } from "@/components/app-locale";

const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(c / 100);
const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));

/** Qui voit le projet, en toutes lettres : « Toute l'équipe », « Moi uniquement » ou les prénoms. */
export function WhoSees({ p, team, me }: { p: ProjectCard; team: { id: string; name: string }[]; me?: string }) {
  const t = useT();
  const names = (p.people ?? []).map((id) => team.find((m) => m.id === id)?.name.split(" ")[0]).filter(Boolean);
  if (p.guests.length) {
    // Avec des invités, on écrit toujours qui est dedans : « Vous, Julien ».
    const all = p.visibility === "team" ? [t("Toute l'équipe"), ...p.guests.map((g) => g.name.split(" ")[0])] : [...new Set([...(p.people ?? []).map((id) => (id === me ? t("Vous") : (team.find((m) => m.id === id) ?? p.guests.find((g) => g.id === id))?.name.split(" ")[0])).filter(Boolean)])];
    return <span className="inline-flex items-center gap-1.5"><Users className="size-3.5 shrink-0" aria-hidden="true" />{all.join(", ")}</span>;
  }
  return <span className="inline-flex items-center gap-1.5">{p.visibility === "private" ? <Lock className="size-3.5 shrink-0" aria-hidden="true" /> : <Users className="size-3.5 shrink-0" aria-hidden="true" />}{p.visibility === "team" ? t("Toute l'équipe") : p.visibility === "private" ? t("Moi uniquement") : names.join(", ")}</span>;
}

/** Liste des projets : avancement, temps passé (et budget), montant à facturer, échéance. */
export function ProjectsList({ projects, customers, canManage, team, me, today }: { projects: ProjectCard[]; customers: CustomerOption[]; canManage: boolean; team: { id: string; name: string }[]; me: string; today: string }) {
  const t = useT();
  const router = useRouter();
  const [filter, setFilter] = useState<"active" | "done" | "archived">("active");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const shown = projects.filter((p) => p.status === filter);
  const toBill = projects.reduce((a, p) => a + timeValue(p.unbilledMinutes, p.hourlyRateCents), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label={t("Projets affichés")}>
          {(Object.keys(PROJECT_STATUS) as (keyof typeof PROJECT_STATUS)[]).map((s) => (
            <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={cn("h-8 rounded-md px-3 text-sm font-medium", filter === s ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>
              {PROJECT_STATUS[s]} <span className="text-muted">{projects.filter((p) => p.status === s).length}</span>
            </button>
          ))}
        </div>
        {canManage && toBill ? <p className="text-sm text-muted">{t("À facturer :")} <span className="font-semibold text-text tabular-nums">{eur(toBill)}</span></p> : null}
        <Button className="ml-auto" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)}>{t("Nouveau projet")}</Button>
      </div>
      {msg ? <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success" role="status">{msg}</p> : null}

      {shown.length === 0 ? (
        <Card className="p-8 text-center">
          <FolderKanban className="mx-auto size-10 text-muted" aria-hidden="true" />
          <p className="mt-3 font-medium">{filter === "active" ? t("Aucun projet en cours") : t("Rien ici")}</p>
          {filter === "active" ? <p className="mx-auto mt-1 max-w-md text-sm text-muted">{t("Un projet regroupe des tâches : un chantier, un client, ou une simple liste de courses. Vous choisissez qui le voit.")}</p> : null}
          {filter === "active" ? <Button className="mt-4" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)}>{t("Créer un projet")}</Button> : null}
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const pct = p.tasks ? Math.round((p.done / p.tasks) * 100) : 0;
            const over = p.budgetMinutes ? p.minutes > p.budgetMinutes : false;
            const late = p.deadline && p.deadline < today && p.status === "active";
            return (
              <li key={p.id}>
                <Link href={`/app/projets/${p.id}`} className="group relative block h-full overflow-hidden rounded-xl border border-border bg-surface p-5 shadow-sm transition-[transform,box-shadow,border-color] duration-200 ease-out hover:border-accent/60 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-0 active:scale-[0.99] motion-safe:hover:-translate-y-1 motion-reduce:transform-none">
                  {/* Lueur de la couleur du projet, au survol. */}
                  <span className={cn("pointer-events-none absolute -top-16 -left-16 size-40 rounded-full opacity-0 blur-3xl transition-opacity duration-300 group-hover:opacity-30 group-focus-visible:opacity-30", colorClass(p.color))} aria-hidden="true" />
                  <div className="relative flex items-start gap-3">
                    <span className={cn("mt-1.5 size-3 shrink-0 rounded-full transition-transform duration-200 group-hover:scale-150 motion-reduce:transform-none", colorClass(p.color))} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{p.name}</p>
                      <p className="flex flex-wrap items-center gap-x-3 text-sm break-words text-muted">{p.customerName ? <span>{p.customerName}</span> : null}<WhoSees p={p} team={team} me={me} /></p>
                    </div>
                    {p.deadline ? <span className={cn("inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium", late ? "bg-danger-soft text-danger" : "bg-surface-muted text-muted")}><CalendarDays className="size-3" aria-hidden="true" />{fdate(p.deadline)}</span> : null}
                  </div>
                  <div className="relative mt-4">
                    <div className="flex justify-between text-xs text-muted"><span>{p.done}/{p.tasks} tâche{p.tasks > 1 ? "s" : ""}</span><span>{pct} %</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-surface-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement"><div className="h-full origin-left rounded-full bg-accent motion-safe:group-hover:animate-[bar-fill_600ms_ease-out]" style={{ width: `${pct}%` }} /></div>
                  </div>
                  <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                    <span className={cn("tabular-nums", over && "font-medium text-danger")}>{fmtMinutes(p.minutes)}{p.budgetMinutes ? ` / ${fmtMinutes(p.budgetMinutes)}` : ""}</span>
                    {canManage && p.unbilledMinutes && p.hourlyRateCents ? <span className="text-muted">{t("À facturer :")} <span className="font-medium text-text tabular-nums">{eur(timeValue(p.unbilledMinutes, p.hourlyRateCents))}</span></span> : null}
                    <ArrowRight className="ml-auto size-5 -translate-x-2 text-accent opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 motion-reduce:transform-none" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {open ? <ProjectDialog project={null} customers={customers} canManage={canManage} team={team} me={me} onClose={() => setOpen(false)} onDone={(tp) => { setOpen(false); setMsg(tp); router.refresh(); }} /> : null}
    </div>
  );
}
