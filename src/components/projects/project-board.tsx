"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarDays, Check, Clock, FileText, Paperclip, Pause, Pencil, Play, Plus, Repeat, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Bars } from "@/components/stats/bars";
import { cn } from "@/lib/cn";
import { MAX_TASK_FILES } from "@/lib/task-files";
import { DraftFiles, FileButton, FilesChip, TaskFiles, sendFiles } from "@/components/todos/task-files";
import { addDays } from "@/lib/planning";
import { PROJECT_STATUS, TASK_STATUS, colorClass, fmtMinutes, parseDuration, timeValue } from "@/lib/projects";
import { addProjectTask, deleteProject, deleteTask, deleteTime, invoiceProjectTime, logTime, moveTask, saveTask, setProjectStatus } from "@/server/actions/projects";
import type { EntryView, ProjectCard, TaskView } from "@/server/projects";
import { PRIORITY_LABEL, RECURRENCE_LABEL, parseQuickAdd, priorityRank, type Recurrence } from "@/lib/todos";
import { PRIO_CHIP, PrioFlag } from "@/components/todos/todo-board";
import { QuickInput } from "@/components/todos/quick-input";
import { WhoSees } from "./projects-list";
import { InviteDialog } from "./invite-dialog";
import { ProjectDialog, type CustomerOption } from "./project-form";
import { useT } from "@/components/app-locale";
import { intlLocale } from "@/lib/i18n/app";

type Member = { id: string; name: string };
type Res = { ok: boolean; id?: string; message?: string; error?: string; url?: string };
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
const TIMER_KEY = "sky-timer";
type Timer = { projectId: string; taskId: string; start: number };

/** Page d'un projet : tâches en colonnes, temps passé (saisie ou chrono), facturation du temps. */
export function ProjectBoard({ project, tasks, entries, team, me, today, canManage, canInvoice, customers, guestOf }: { /** Vu par un invité : nom de l'entreprise qui partage le projet. */ guestOf?: string; project: ProjectCard; tasks: TaskView[]; entries: EntryView[]; team: Member[]; me: string; today: string; canManage: boolean; canInvoice: boolean; customers: CustomerOption[] }) {
  const t = useT();
  const router = useRouter();
  const [tab, setTab] = useState<"tasks" | "time">("tasks");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // « ?tache=… » : ouverte depuis « Mes tâches » ou « Qui fait quoi ».
  const asked = useSearchParams().get("tache");
  const [task, setTask] = useState<TaskView | { status: string } | null>(() => tasks.find((x) => x.id === asked) ?? null);
  // Un projet réservé à certaines personnes ne se confie qu'à elles.
  const people = useMemo(() => (project.people ? team.filter((m) => project.people!.includes(m.id)) : team), [project.people, team]);
  const [edit, setEdit] = useState(false);
  const [invite, setInvite] = useState(false);
  const [confirm, setConfirm] = useState<"delete" | "invoice" | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const plain = !project.minutes && !project.hourlyRateCents && !project.budgetMinutes && !project.customerId;
  const names = new Map(team.map((m) => [m.id, m.name]));
  const unbilledMinutes = entries.filter((e) => e.billable && !e.billed).reduce((a, e) => a + e.minutes, 0);

  const run = (fn: () => Promise<Res>, after?: (r: Res) => void) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error ?? t("Action impossible.") });
      if (r.ok) after?.(r);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <Link href={guestOf ? "/projets-partages" : "/app/projets"} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden="true" />{t(guestOf ? "Projets partagés" : "Projets")}</Link>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("mt-2.5 size-3.5 shrink-0 rounded-full", colorClass(project.color))} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-0">
          <h1 className="text-2xl font-semibold">{project.name}</h1>
          <p className="text-sm text-muted">
            {project.customerId ? <><Link href={`/app/clients/${project.customerId}`} className="hover:text-text">{project.customerName}</Link> · </> : null}
            {guestOf ? <span className="block">{t("Partagé par {name}", { name: guestOf })}</span> : null}<WhoSees p={project} team={team} me={me} />
            {project.deadline ? ` · échéance ${fdate(project.deadline)}` : ""}
            {project.status !== "active" ? ` · ${PROJECT_STATUS[project.status as keyof typeof PROJECT_STATUS]}` : ""}
          </p>
        </div>
        {project.canEdit ? (
          <div className="flex flex-wrap gap-2 max-sm:pl-6">
            <Button icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setInvite(true)}>{t("Inviter")}</Button>
            <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden="true" />} onClick={() => setEdit(true)}>{t("Modifier")}</Button>
            {project.status === "active" ? <Button variant="secondary" icon={<Check className="size-4" aria-hidden="true" />} disabled={pending} onClick={() => run(() => setProjectStatus(project.id, "done"))}>Terminer</Button> : <Button variant="secondary" disabled={pending} onClick={() => run(() => setProjectStatus(project.id, "active"))}>Réouvrir</Button>}
          </div>
        ) : null}
      </div>
      {project.description ? <p className="max-w-prose whitespace-pre-line text-sm text-muted">{t(project.description)}</p> : null}

      {/* Simple liste de tâches : ni temps, ni budget, ni client, donc rien à compter ni à facturer. */}
      {plain ? null : <div className="grid gap-3 sm:grid-cols-3 sky:max-sm:grid-cols-2 sky:max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
        <Card className="p-4"><p className="text-sm text-muted">Avancement</p><p className="mt-1 text-xl font-semibold tabular-nums">{project.done}/{project.tasks} tâches</p></Card>
        <Card className="p-4"><p className="text-sm text-muted">{t("Temps passé")}</p><p className={cn("mt-1 text-xl font-semibold tabular-nums", project.budgetMinutes && project.minutes > project.budgetMinutes && "text-danger")}>{fmtMinutes(project.minutes)}</p><p className="text-xs text-muted">{project.budgetMinutes ? `Budget : ${fmtMinutes(project.budgetMinutes)}${project.minutes > project.budgetMinutes ? " (dépassé)" : ` (reste ${fmtMinutes(project.budgetMinutes - project.minutes)})`}` : t("Pas de budget fixé")}</p></Card>
        <Card className="p-4">
          <p className="text-sm text-muted">{t("À facturer")}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{canManage && project.hourlyRateCents ? eur(timeValue(unbilledMinutes, project.hourlyRateCents)) : fmtMinutes(unbilledMinutes)}</p>
          {canManage && canInvoice ? (
            <Button size="sm" variant="secondary" className="mt-2" disabled={!unbilledMinutes || pending} icon={<FileText className="size-4" aria-hidden="true" />} onClick={() => setConfirm("invoice")}>{t("Facturer le temps")}</Button>
          ) : <p className="text-xs text-muted">{t("Temps facturable pas encore facturé")}</p>}
        </Card>
      </div>}

      {guestOf ? null : <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-surface-muted p-1" role="tablist" aria-label="Vue">
          {([["tasks", "Tâches"], ["time", "Temps"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("h-8 rounded-md px-3 text-sm font-medium", tab === k ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{l}</button>)}
        </div>
        <TimerButton projectId={project.id} tasks={tasks} today={today} onLogged={(tp) => { setMsg({ ok: true, text: tp }); router.refresh(); }} />
      </div>}
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {tab === "tasks" ? (
        <div className="space-y-3">
          {project.status === "active" ? <QuickTask projectId={project.id} people={people} today={today} onError={(text) => setMsg(text ? { ok: false, text } : null)} /> : null}
          {/* Sur téléphone, les étapes se lisent de haut en bas ; à partir de la tablette, en colonnes. */}
          <div className="grid gap-3 md:grid-cols-4">
            {TASK_STATUS.map((s) => {
              const col = tasks.filter((tp) => tp.status === s.id).sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
              return (
                <section
                  key={s.id}
                  aria-labelledby={`ts-${s.id}`}
                  onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s.id); } }}
                  onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                  onDrop={(e) => { e.preventDefault(); setOver(null); const tp = tasks.find((x) => x.id === drag); setDrag(null); if (tp && tp.status !== s.id) run(() => moveTask(tp.id, s.id)); }}
                  className={cn("min-w-0 rounded-xl bg-surface-muted/60 p-2 transition-colors", over === s.id && "bg-accent-soft")}
                >
                  <h2 id={`ts-${s.id}`} className="mb-2 flex items-center justify-between px-2 pt-1 text-sm font-semibold">{t(s.label)}<span className="text-xs font-normal text-muted">{col.length}</span></h2>
                  <ul className="space-y-2">
                    {col.map((tp) => {
                      const late = tp.dueDate && tp.dueDate < today && tp.status !== "done";
                      return (
                        <li key={tp.id} draggable onDragStart={() => setDrag(tp.id)} onDragEnd={() => { setDrag(null); setOver(null); }} className={cn(drag === tp.id && "opacity-50")}>
                          <button type="button" onClick={() => { setMsg(null); setTask(tp); }} className="w-full rounded-lg border border-border bg-surface p-3 text-left shadow-sm hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            <span className={cn("block text-sm font-medium", tp.status === "done" && "text-muted line-through")}>{t(tp.title)}</span>
                            <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                              {tp.priority < 4 ? <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", PRIO_CHIP[tp.priority], tp.status === "done" && "opacity-50")}><PrioFlag p={tp.priority} className="size-3" />{t(PRIORITY_LABEL[tp.priority]!)}</span> : null}
                              {tp.assigneeMemberId ? <span className="inline-flex items-center gap-1"><UserRound className="size-3" aria-hidden="true" />{names.get(tp.assigneeMemberId) ?? "?"}</span> : null}
                              {tp.dueDate ? <span className={cn("inline-flex items-center gap-1", late && "font-semibold text-danger")}><CalendarDays className="size-3" aria-hidden="true" />{fdate(tp.dueDate)}{tp.dueTime ? ` ${tp.dueTime}` : ""}</span> : null}
                              {tp.recurrence ? <span className="inline-flex items-center gap-1"><Repeat className="size-3" aria-hidden="true" />{t(RECURRENCE_LABEL[tp.recurrence as Recurrence])}</span> : null}
                              <FilesChip n={tp.files} />
                              {tp.minutes || tp.estimateMinutes ? <span className="inline-flex items-center gap-1"><Clock className="size-3" aria-hidden="true" />{fmtMinutes(tp.minutes)}{tp.estimateMinutes ? ` / ${fmtMinutes(tp.estimateMinutes)}` : ""}</span> : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    <li><button type="button" onClick={() => { setMsg(null); setTask({ status: s.id }); }} className="flex h-9 w-full items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-surface hover:text-text"><Plus className="size-4" aria-hidden="true" />{t("Ajouter")}</button></li>
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <TimeTab project={project} tasks={tasks} entries={entries} team={team} me={me} today={today} canManage={canManage} pending={pending} onRun={run} />
      )}

      {project.canEdit ? (
        <div className="flex flex-wrap gap-2 border-tp border-border pt-4">
          {project.status !== "archived" ? <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setProjectStatus(project.id, "archived"))}>Archiver</Button> : null}
          <Button variant="ghost" size="sm" className="text-danger" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm("delete")}>{t("Supprimer le projet")}</Button>
        </div>
      ) : null}

      {task ? <TaskDialog projectId={project.id} task={"id" in task ? task : null} status={task.status} team={people} onClose={() => setTask(null)} onDone={(tp) => { setTask(null); setMsg({ ok: true, text: tp }); router.refresh(); }} /> : null}
      {edit ? <ProjectDialog project={project} customers={customers} canManage={canManage} team={team} me={me} onClose={() => setEdit(false)} onDone={(tp) => { setEdit(false); setMsg({ ok: true, text: tp }); router.refresh(); }} /> : null}
      {invite ? <InviteDialog projectId={project.id} projectName={project.name} onClose={() => setInvite(false)} onChange={() => router.refresh()} /> : null}
      <ConfirmDialog
        open={!!confirm}
        title={confirm === "delete" ? t("Supprimer ce projet ?") : t("Facturer le temps ?")}
        confirmLabel={confirm === "delete" ? "Supprimer" : t("Créer le brouillon")}
        danger={confirm === "delete"}
        loading={pending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run(() => (confirm === "delete" ? deleteProject(project.id) : invoiceProjectTime(project.id)), (r) => { setConfirm(null); if (r.url) router.push(r.url); })}
      >
        {confirm === "delete" ? t("Les tâches et le temps noté sont supprimés. Les factures déjà faites restent.") : `Un brouillon de facture est créé pour ${project.customerName ?? "le client"} : ${fmtMinutes(unbilledMinutes)}${project.hourlyRateCents ? ` à ${eur(project.hourlyRateCents)} de l'heure` : ""}, une ligne par tâche. Vous pourrez le relire avant de l'émettre.`}
      </ConfirmDialog>
    </div>
  );
}

/** Ajout rapide : « Appeler Marc demain 14h urgent @Lucas », puis Entrée. La fenêtre complète s'ouvre en touchant la tâche. */
function QuickTask({ projectId, people, today, onError }: { projectId: string; people: Member[]; today: string; onError: (text: string | null) => void }) {
  const t = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const q = text.trim() ? parseQuickAdd(text, today, [], people) : null;
  const read = q ? [q.priority < 4 ? t(PRIORITY_LABEL[q.priority]!) : null, q.dueDate ? `${fdate(q.dueDate)}${q.dueTime ? ` ${q.dueTime}` : ""}` : null, q.recurrence ? t(RECURRENCE_LABEL[q.recurrence]) : null, people.find((p) => p.id === q.assigneeId)?.name].filter(Boolean) : [];
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    onError(null);
    start(async () => {
      const r: Res = await addProjectTask({ projectId, text: value }).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) { onError(r.error ?? t("Action impossible.")); setText((now) => now || value); }
      router.refresh();
    });
    input.current?.focus();
  };
  return (
    <form onSubmit={add} className="rounded-xl border border-border bg-surface p-2 shadow-sm focus-within:border-accent">
      <div className="flex items-center gap-2">
        <Plus className="ml-1 size-5 shrink-0 text-accent" aria-hidden="true" />
        <QuickInput inputRef={input} value={text} onValue={setText} people={people} maxLength={500} autoComplete="off" enterKeyHint="done" aria-label={t("Ajouter une tâche")} placeholder={t("Ajouter une tâche…")} className="h-11 min-w-0 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm" />
        <Button type="submit" loading={pending} disabled={!text.trim()}>{t("Ajouter")}</Button>
      </div>
      <p className={cn("px-2 pb-1 text-sm text-muted", !read.length && "max-sm:hidden")} aria-live="polite">{read.length ? read.join(" · ") : t("Écrivez aussi la date, la priorité et la personne : « Appeler Marc demain 14h urgent @prénom ».")}</p>
    </form>
  );
}

function TimeTab({ project, tasks, entries, team, me, today, canManage, pending, onRun }: { project: ProjectCard; tasks: TaskView[]; entries: EntryView[]; team: Member[]; me: string; today: string; canManage: boolean; pending: boolean; onRun: (fn: () => Promise<Res>, after?: (r: Res) => void) => void }) {
  const t = useT();
  const [f, setF] = useState({ day: today, duration: "", taskId: "", note: "", billable: true, memberId: me });
  const [err, setErr] = useState<string | null>(null);
  const titles = new Map(tasks.map((tp) => [tp.id, tp.title]));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const minutes = parseDuration(f.duration);
    if (!minutes) return setErr(t("Durée non comprise : écrivez par exemple 1h30, 45 ou 2,5."));
    setErr(null);
    onRun(() => logTime({ projectId: project.id, taskId: f.taskId, memberId: f.memberId, day: f.day, minutes, note: f.note, billable: f.billable }), () => setF((s) => ({ ...s, duration: "", note: "" })));
  };
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const byDay = new Map<string, EntryView[]>();
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_120px_1fr_1fr_auto] lg:items-end" noValidate>
          <Field label="Jour" htmlFor="te-day"><Input id="te-day" type="date" max={today} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
          <Field label={t("Durée")} htmlFor="te-dur"><Input id="te-dur" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} placeholder="1h30" /></Field>
          <Field label="Tâche" htmlFor="te-task">
            <Select id="te-task" value={f.taskId} onChange={(e) => setF({ ...f, taskId: e.target.value })}>
              <option value="">{t("Sans tâche précise")}</option>
              {tasks.map((tp) => <option key={tp.id} value={tp.id}>{t(tp.title)}</option>)}
            </Select>
          </Field>
          <Field label={t("Note (facultatif)")} htmlFor="te-note"><Input id="te-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} /></Field>
          <Button type="submit" loading={pending} icon={<Plus className="size-4" aria-hidden="true" />}>Noter</Button>
          <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-5">
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={f.billable} onChange={(e) => setF({ ...f, billable: e.target.checked })} className="size-4" />Facturable</label>
            {canManage && team.length > 1 ? (
              <label className="inline-flex items-center gap-2 text-sm">Pour
                <select value={f.memberId} onChange={(e) => setF({ ...f, memberId: e.target.value })} className="h-9 rounded-lg border border-border bg-surface px-2 text-sm">{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              </label>
            ) : null}
          </div>
        </form>
        {err ? <p className="mt-3 text-sm text-danger" role="alert">{err}</p> : null}
      </Card>
      {entries.length ? (
        <Card className="p-5">
          <h2 className="mb-4 text-lg font-semibold">{t("Vos 14 derniers jours")}</h2>
          <Bars title={t("Temps passé")} unit="min" labels={last14.map((d) => fdate(d))} series={[{ name: t("Temps passé"), values: last14.map((d) => (byDay.get(d) ?? []).reduce((n, e) => n + e.minutes, 0)) }]} />
        </Card>
      ) : null}
      {entries.length === 0 ? <Card className="p-8 text-center text-sm text-muted">{t("Aucun temps noté sur ce projet. Utilisez le chrono ou notez vos heures ci-dessus.")}</Card> : (
        <Card className="overflow-hidden">
          {[...byDay].map(([d, list]) => (
            <div key={d}>
              <h3 className="flex justify-between border-b border-border bg-surface-muted/60 px-5 py-2 text-sm font-medium"><span>{new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00Z`))}</span><span className="tabular-nums">{fmtMinutes(list.reduce((a, e) => a + e.minutes, 0))}</span></h3>
              <ul className="divide-y divide-border">
                {list.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="w-16 shrink-0 font-medium tabular-nums">{fmtMinutes(e.minutes)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{e.taskId ? titles.get(e.taskId) ?? t("Tâche supprimée") : t("Sans tâche précise")}{e.note ? <span className="text-muted"> · {e.note}</span> : null}</span>
                      <span className="block text-xs text-muted">{e.memberName ?? t("Ancien membre")}</span>
                    </span>
                    {e.billed ? <span className="rounded bg-success-soft px-1.5 text-xs font-medium text-success">Facturé</span> : !e.billable ? <span className="rounded bg-surface-muted px-1.5 text-xs text-muted">{t("Non facturable")}</span> : null}
                    {!e.billed && (e.memberId === me || canManage) ? <button type="button" disabled={pending} onClick={() => onRun(() => deleteTime(e.id))} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger" aria-label={`Supprimer ${fmtMinutes(e.minutes)} du ${fdate(e.day)}`}><Trash2 className="size-4" aria-hidden="true" /></button> : <span className="size-9" />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

/** Chrono : démarre sur ce projet (mémorisé dans ce navigateur), et à l'arrêt note le temps écoulé. */
function TimerButton({ projectId, tasks, today, onLogged }: { projectId: string; tasks: TaskView[]; today: string; onLogged: (tp: string) => void }) {
  const t = useT();
  const [timer, setTimer] = useState<Timer | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [taskId, setTaskId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const raw = localStorage.getItem(TIMER_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setTimer(JSON.parse(raw));
    } catch {}
  }, []);
  useEffect(() => {
    if (!timer) return;
    const tv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tv);
  }, [timer]);
  const mine = timer?.projectId === projectId;
  const elapsed = timer ? Math.max(0, Math.floor((now - timer.start) / 1000)) : 0;
  const hms = `${Math.floor(elapsed / 3600)}:${String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const begin = () => {
    const tv = { projectId, taskId, start: Date.now() };
    try { localStorage.setItem(TIMER_KEY, JSON.stringify(tv)); } catch {}
    setTimer(tv);
    setNow(Date.now());
  };
  const stop = () => {
    if (!timer) return;
    // Arrondi à la minute la plus proche : un chrono lancé puis arrêté aussitôt n'ajoute rien.
    const minutes = Math.round(elapsed / 60);
    if (minutes < 1) {
      cancel();
      return onLogged(t("Moins de 30 secondes : aucun temps n'a été ajouté."));
    }
    start(async () => {
      setError(null);
      const r: Res = await logTime({ projectId: timer.projectId, taskId: timer.taskId, day: today, minutes, note: "", billable: true }).catch(() => ({ ok: false, error: t("Envoi impossible.") }));
      if (!r.ok) return setError(r.error ?? t("Envoi impossible."));
      try { localStorage.removeItem(TIMER_KEY); } catch {}
      setTimer(null);
      onLogged(r.message ?? t("Temps noté."));
    });
  };
  const cancel = () => { try { localStorage.removeItem(TIMER_KEY); } catch {} setTimer(null); };
  if (timer && !mine) return <p className="text-sm text-muted">Un chrono tourne sur un autre projet ({hms}).</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {timer ? (
        <>
          <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent-soft px-3 font-semibold text-accent tabular-nums" role="timer" aria-label="Chrono">{hms}</span>
          <Button variant="secondary" loading={pending} icon={<Pause className="size-4" aria-hidden="true" />} onClick={stop}>{t("Arrêter et noter")}</Button>
          <button type="button" onClick={cancel} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Annuler le chrono")}><X className="size-4" aria-hidden="true" /></button>
        </>
      ) : (
        <>
          {tasks.length ? (
            <select value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label={t("Tâche chronométrée")} className="h-10 max-w-48 rounded-lg border border-border bg-surface px-2 text-sm">
              <option value="">{t("Sans tâche précise")}</option>
              {tasks.filter((tp) => tp.status !== "done").map((tp) => <option key={tp.id} value={tp.id}>{t(tp.title)}</option>)}
            </select>
          ) : null}
          <Button variant="secondary" icon={<Play className="size-4" aria-hidden="true" />} onClick={begin}>Chrono</Button>
        </>
      )}
      {error ? <span className="text-sm text-danger" role="alert">{error}</span> : null}
    </div>
  );
}

function TaskDialog({ projectId, task, status, team, onClose, onDone }: { projectId: string; task: TaskView | null; status: string; team: Member[]; onClose: () => void; onDone: (tp: string) => void }) {
  const t = useT();
  const ref = useRef<HTMLFormElement>(null);
  const [f, setF] = useState({ title: task?.title ?? "", description: task?.description ?? "", assigneeMemberId: task?.assigneeMemberId ?? "", dueDate: task?.dueDate ?? "", estimate: task?.estimateMinutes ? fmtMinutes(task.estimateMinutes).replace(/\s/g, "") : "", status: task?.status ?? status, priority: task?.priority ?? 4, dueTime: task?.dueTime ?? "", recurrence: task?.recurrence ?? "" });
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const est = f.estimate.trim() ? parseDuration(f.estimate.replace("min", "m")) : null;
    if (f.estimate.trim() && est === null) return setError(t("Estimation non comprise : écrivez par exemple 2h ou 30."));
    start(async () => {
      setError(null);
      const r: Res = await saveTask({ id: task?.id, projectId, title: f.title, description: f.description, status: f.status, assigneeMemberId: f.assigneeMemberId, dueDate: f.dueDate, estimateMinutes: est ?? "", priority: f.priority, dueTime: f.dueDate ? f.dueTime || null : null, recurrence: (f.recurrence || null) as Recurrence | null }).catch(() => ({ ok: false, error: t("Envoi impossible. Vérifiez votre connexion et réessayez.") }));
      if (!r.ok) return setError(r.error ?? t("Envoi impossible."));
      // Statut changé dans la fenêtre (sans glisser-déposer : téléphone, clavier).
      if (task && f.status !== task.status) {
        const m: Res = await moveTask(task.id, f.status).catch(() => ({ ok: false, error: t("Statut non enregistré.") }));
        if (!m.ok) return setError(m.error ?? t("Statut non enregistré."));
      }
      const bad = !task && r.id && files.length ? await sendFiles("project", r.id, files, t) : null;
      onDone(bad ? `${t("La tâche est ajoutée, mais un fichier manque.")} ${bad}` : (r.message ?? t("Enregistré.")));
    });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="tk-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form ref={ref} onSubmit={submit} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl" noValidate>
        <h2 id="tk-title" className="text-lg font-semibold">{task ? t("Modifier la tâche") : t("Nouvelle tâche")}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Titre" htmlFor="tk-name" className="sm:col-span-2"><Input id="tk-name" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} required /></Field>
          <Field label="Statut" htmlFor="tk-status">
            <Select id="tk-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {TASK_STATUS.map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
            </Select>
          </Field>
          <Field label={t("Priorité")} htmlFor="tk-prio">
            <Select id="tk-prio" value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })}>
              {[1, 2, 4, 3].map((p) => <option key={p} value={p}>{t(PRIORITY_LABEL[p]!)}</option>)}
            </Select>
          </Field>
          <Field label={t("Pour qui")} htmlFor="tk-who">
            <Select id="tk-who" value={f.assigneeMemberId} onChange={(e) => setF({ ...f, assigneeMemberId: e.target.value })}>
              <option value="">{t("Personne")}</option>
              {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          </Field>
          <Field label={t("Pour le")} htmlFor="tk-due"><Input id="tk-due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value, ...(e.target.value ? {} : { recurrence: "" }) })} /></Field>
          {f.dueDate ? <Field label={t("Heure (facultatif)")} htmlFor="tk-time"><Input id="tk-time" type="time" value={f.dueTime} onChange={(e) => setF({ ...f, dueTime: e.target.value })} /></Field> : null}
          {f.dueDate ? <Field label={t("Répéter")} htmlFor="tk-rec"><Select id="tk-rec" value={f.recurrence} onChange={(e) => setF({ ...f, recurrence: e.target.value })}><option value="">{t("Jamais")}</option>{Object.entries(RECURRENCE_LABEL).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field> : null}
          <Field label={t("Temps estimé")} htmlFor="tk-est" hint="Ex. : 2h, 30"><Input id="tk-est" value={f.estimate} onChange={(e) => setF({ ...f, estimate: e.target.value })} /></Field>
          <Field label={t("Détails (facultatif)")} htmlFor="tk-desc" className="sm:col-span-2"><Textarea id="tk-desc" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={8000} /></Field>
          <div className="space-y-2 sm:col-span-2">
            {task ? <TaskFiles kind="project" taskId={task.id} /> : <><FileButton onFiles={(f) => setFiles((x) => [...x, ...f].slice(0, MAX_TASK_FILES))} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-muted"><Paperclip className="size-4" aria-hidden="true" />{t("Ajouter un fichier")}</FileButton><DraftFiles files={files} onRemove={(i) => setFiles((x) => x.filter((_, k) => k !== i))} /></>}
          </div>
        </div>
        {error ? <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {task ? <Button type="button" variant="ghost" className="text-danger sm:mr-auto" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm(true)} disabled={pending}>Supprimer</Button> : <span className="sm:mr-auto" />}
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending}>{t("Enregistrer")}</Button>
        </div>
      </form>
      <ConfirmDialog open={confirm} title={t("Supprimer cette tâche ?")} confirmLabel="Supprimer" danger loading={pending} onCancel={() => setConfirm(false)} onConfirm={() => task && start(async () => { const r: Res = await deleteTask(task.id); if (!r.ok) { setConfirm(false); return setError(r.error ?? t("Suppression impossible.")); } onDone(r.message ?? "Supprimée."); })}>
        {t("Le temps déjà noté sur cette tâche reste dans le projet.")}
      </ConfirmDialog>
    </div>
  );
}
