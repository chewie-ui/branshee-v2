"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, count, eq, inArray, isNotNull, ne, notInArray, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { customers, members, projectMembers, projectTasks, projects, timeEntries } from "@/db/schema";
import { newLine } from "@/lib/invoicing";
import { PROJECT_COLORS, PROJECT_STATUS, fmtMinutes, isTaskStatus } from "@/lib/projects";
import { todayIn } from "@/lib/planning";
import { nextDue, parseQuickAdd, type Recurrence } from "@/lib/todos";
import { requireContext, type AppContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { peopleOf, projectRights, seesProject, teamOf, unbilled } from "@/server/projects";
import { dropRefs, refsBefore } from "@/server/task-files";
import { guestContext, guestContextForTask, guestsOf } from "@/server/project-guests";
import { isLocked } from "@/server/plan";
import { publishTodo } from "@/server/realtime";
import { notifyTodoMember } from "@/server/todo-activity";
import { saveDocument } from "@/server/actions/invoicing";

type Result = { ok: true; message?: string; id?: string; url?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const NOT_FOUND = { ok: false as const, error: "Introuvable." };
/** Les tâches de projets s'affichent aussi dans « Mes tâches » et « Qui fait quoi ». */
const refresh = (ctx: AppContext) => { revalidatePath("/app/projets", "layout"); revalidatePath("/app/taches", "layout"); revalidatePath("/projets-partages", "layout"); void publishTodo(ctx.business.id); };
const day = z.union([z.literal(""), z.iso.date()]).transform((v) => v || null);
const opt = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const minutes = z.union([z.literal(""), z.number().int().min(0).max(100_000)]).transform((v) => (v === "" ? null : v));

/** `on` : le projet ou la tâche visés ; un invité de ce projet peut alors agir, dans les limites de son rôle. */
async function member(on?: { project: string } | { task: string }): Promise<{ ctx: AppContext; error: null } | { ctx: AppContext; error: { ok: false; error: string } }> {
  const guest = !on ? null : "project" in on ? await guestContext(on.project) : await guestContextForTask(on.task);
  if (guest) return guest.impersonating ? { ctx: guest, error: SUPERVISION } : (await isLocked(guest.business.id, guest.business.brand)) ? { ctx: guest, error: { ok: false, error: "Ce projet est en lecture seule pour le moment : l'abonnement de l'entreprise qui vous a invité est arrêté." } } : { ctx: guest, error: null };
  const ctx = await requireContext(undefined, { app: "projets" });
  return ctx.impersonating ? { ctx, error: SUPERVISION } : { ctx, error: null };
}
/** Un projet que je vois, avec les personnes qui le voient (null = toute l'équipe). */
async function seenProject(ctx: AppContext, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.businessId, ctx.business.id), seesProject(ctx)));
  if (!p) return null;
  const chosen = p.visibility === "members" ? (await db.select({ id: projectMembers.memberId }).from(projectMembers).where(eq(projectMembers.projectId, p.id))).map((m) => m.id) : [];
  const guests = await guestsOf(p.id);
  return { ...p, guests, people: peopleOf({ visibility: p.visibility, createdBy: p.createdByMemberId }, chosen.filter((m) => !guests.some((g) => g.id === m)), guests) };
}
/** Une tâche d'un projet que je vois. */
async function seenTask(ctx: AppContext, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [t] = await db.select().from(projectTasks).where(and(eq(projectTasks.id, id), eq(projectTasks.businessId, ctx.business.id)));
  const project = t ? await seenProject(ctx, t.projectId) : null;
  return t && project ? { ...t, project } : null;
}
const mayEdit = (ctx: AppContext, p: { createdByMemberId: string | null }) => projectRights(ctx).manage || p.createdByMemberId === ctx.member.id;
const EDITOR = { ok: false as const, error: "Seul l'auteur du projet (ou le responsable) peut le modifier." };

/** La personne peut-elle recevoir une tâche de ce projet ? Le message d'erreur, sinon null. */
async function refused(ctx: AppContext, p: { people: string[] | null; guests: { id: string }[] }, memberId: string | null) {
  if (!memberId || p.guests.some((g) => g.id === memberId)) return null;
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id), eq(members.status, "active")));
  if (!m) return "Cette personne ne fait plus partie de l'équipe.";
  return p.people && !p.people.includes(memberId) ? "Cette personne ne voit pas ce projet : ajoutez-la d'abord dans « Modifier »." : null;
}
/** Une seule personne voit le projet : ses nouvelles tâches sont pour elle. */
const only = (p: { people: string[] | null }, memberId: string | null) => memberId ?? (p.people?.length === 1 ? p.people[0]! : null);
/** Cloche et notification de la personne à qui la tâche est confiée ; après la réponse. */
function tell(ctx: AppContext, memberId: string | null, title: string, projectId: string) {
  if (!memberId || memberId === ctx.member.id) return;
  after(() => notifyTodoMember(ctx, memberId, { title: "Une tâche vous est confiée", body: `${ctx.user.name} : « ${title.slice(0, 120)} »`, url: `/app/projets/${projectId}` }));
}
async function ownMember(businessId: string, id: string | null) {
  if (!id) return true;
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, id), eq(members.businessId, businessId)));
  return !!m;
}

/* ───────── Projets ───────── */

const projectSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Donnez un nom au projet.").max(120),
  description: opt(1000),
  customerId: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  color: z.enum(Object.keys(PROJECT_COLORS) as [string, ...string[]]).default("indigo"),
  rate: z.union([z.number(), z.string()]).transform((v) => Math.round(Number(String(v).replace(",", ".") || 0) * 100)).pipe(z.number().int().min(0, "Tarif invalide.").max(10_000_00, "Tarif invalide.")),
  budgetHours: z.union([z.number(), z.string()]).transform((v) => (String(v).trim() === "" ? null : Math.round(Number(String(v).replace(",", ".")) * 60))).pipe(z.number().int().min(0, "Budget invalide.").max(1_000_000).nullable()),
  deadline: day,
  /** Absents (application mobile) : inchangés. */
  visibility: z.enum(["team", "members", "private"]).optional(),
  memberIds: z.array(z.uuid()).max(200).optional(),
});

export async function saveProject(input: z.input<typeof projectSchema>): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  const v = projectSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  const manage = projectRights(ctx).manage;
  const before = d.id ? await seenProject(ctx, d.id) : null;
  if (d.id && !before) return NOT_FOUND;
  if (before && !mayEdit(ctx, before)) return EDITOR;
  if (d.customerId && manage) {
    const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, d.customerId), eq(customers.businessId, ctx.business.id)));
    if (!c) return { ok: false, error: "Client introuvable." };
  }
  const visibility = d.visibility ?? before?.visibility ?? "team";
  const author = before ? before.createdByMemberId : ctx.member.id;
  const chosen = d.visibility === "members" && d.memberIds?.length ? (await db.select({ id: members.id }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), inArray(members.id, d.memberIds)))).map((m) => m.id) : [];
  const guests = before?.guests ?? [];
  if (d.visibility === "members" && !guests.length && !chosen.some((m) => m !== author)) return { ok: false, error: "Choisissez au moins une personne, ou « Moi uniquement »." };
  if (before && d.visibility && d.visibility !== "team") {
    // Personne ne garde une tâche dans un projet qu'il ne voit plus.
    const people = peopleOf({ visibility, createdBy: author }, chosen, guests)!;
    const [left] = await db.select({ name: members.displayName, n: count() }).from(projectTasks).innerJoin(members, eq(members.id, projectTasks.assigneeMemberId)).where(and(eq(projectTasks.projectId, before.id), ne(projectTasks.status, "done"), isNotNull(projectTasks.assigneeMemberId), people.length ? notInArray(projectTasks.assigneeMemberId, people) : undefined)).groupBy(members.displayName).limit(1);
    if (left) return { ok: false, error: `${left.name} a encore ${left.n} tâche${left.n > 1 ? "s" : ""} dans ce projet : ajoutez cette personne, ou confiez ses tâches à quelqu'un d'autre.` };
  }
  // Client, tarif et budget : réservés à qui gère les factures.
  const values = { name: d.name, description: d.description, color: d.color, deadline: d.deadline, visibility, updatedAt: new Date(), ...(manage ? { customerId: d.customerId, hourlyRateCents: d.rate, budgetMinutes: d.budgetHours } : {}) };
  const setPeople = async (tx: Pick<typeof db, "delete" | "insert">, projectId: string) => {
    if (!d.visibility) return;
    // Les invités extérieurs se gèrent à part (« Inviter ») : changer qui voit le projet ne les retire pas.
    await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, projectId), guests.length ? notInArray(projectMembers.memberId, guests.map((g) => g.id)) : undefined));
    if (chosen.length) await tx.insert(projectMembers).values(chosen.map((memberId) => ({ projectId, memberId })));
  };
  if (before) {
    await db.transaction(async (tx) => {
      await tx.update(projects).set(values).where(eq(projects.id, before.id));
      await setPeople(tx, before.id);
    });
    refresh(ctx);
    return { ok: true, message: "Projet enregistré.", id: before.id };
  }
  const row = await db.transaction(async (tx) => {
    const [p] = await tx.insert(projects).values({ ...values, businessId: ctx.business.id, createdByMemberId: ctx.member.id }).returning({ id: projects.id });
    await setPeople(tx, p!.id);
    return p;
  });
  refresh(ctx);
  return { ok: true, message: "Projet créé.", id: row!.id, url: `/app/projets/${row!.id}` };
}

export async function setProjectStatus(id: string, status: string): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  const p = status in PROJECT_STATUS ? await seenProject(ctx, id) : null;
  if (!p) return NOT_FOUND;
  if (!mayEdit(ctx, p)) return EDITOR;
  const done = await db.update(projects).set({ status, updatedAt: new Date() }).where(and(eq(projects.id, id), eq(projects.businessId, ctx.business.id))).returning({ id: projects.id });
  if (!done.length) return NOT_FOUND;
  refresh(ctx);
  return { ok: true, message: status === "done" ? "Projet terminé. Bravo !" : status === "archived" ? "Projet archivé." : "Projet réouvert." };
}

export async function deleteProject(id: string): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  const p = await seenProject(ctx, id);
  if (!p) return NOT_FOUND;
  if (!mayEdit(ctx, p)) return EDITOR;
  const refs = await refsBefore(ctx.business.id, { project: p.id });
  await db.delete(projects).where(and(eq(projects.id, id), eq(projects.businessId, ctx.business.id)));
  await dropRefs(refs);
  refresh(ctx);
  return { ok: true, message: "Projet supprimé.", url: "/app/projets" };
}

/* ───────── Tâches ───────── */

const taskSchema = z.object({
  id: z.uuid().optional(),
  projectId: z.uuid(),
  title: z.string().trim().min(1, "Donnez un titre à la tâche.").max(200),
  description: opt(8000),
  status: z.string().refine(isTaskStatus).default("todo"),
  assigneeMemberId: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  dueDate: day,
  estimateMinutes: minutes,
  /** Absents (application mobile) : inchangés. */
  priority: z.number().int().min(1).max(4).optional(),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  recurrence: z.enum(["daily", "weekdays", "weekly", "monthly", "yearly"]).nullable().optional(),
});

export async function saveTask(input: z.input<typeof taskSchema>): Promise<Result> {
  const { ctx, error } = await member({ project: String(input?.projectId) });
  if (error) return error;
  const v = taskSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  const project = await seenProject(ctx, d.projectId);
  if (!project) return NOT_FOUND;
  const before = d.id ? await seenTask(ctx, d.id) : null;
  if (d.id && before?.projectId !== project.id) return NOT_FOUND;
  if (d.assigneeMemberId !== (before?.assigneeMemberId ?? null)) {
    const no = await refused(ctx, project, d.assigneeMemberId);
    if (no) return { ok: false, error: no };
  }
  if (d.recurrence && !d.dueDate) return { ok: false, error: "Choisissez une date pour répéter cette tâche." };
  const values = { title: d.title, description: d.description, assigneeMemberId: d.assigneeMemberId, dueDate: d.dueDate, estimateMinutes: d.estimateMinutes, priority: d.priority, dueTime: d.dueTime, recurrence: d.recurrence, updatedAt: new Date() };
  let id = before?.id;
  if (before) await db.update(projectTasks).set(values).where(eq(projectTasks.id, before.id));
  else [{ id }] = (await insertTask(ctx, { ...values, assigneeMemberId: only(project, d.assigneeMemberId), projectId: project.id, status: d.status, completedAt: d.status === "done" ? new Date() : null })) as [{ id: string }];
  if (d.assigneeMemberId !== (before?.assigneeMemberId ?? null)) tell(ctx, d.assigneeMemberId, d.title, project.id);
  refresh(ctx);
  return { ok: true, id, message: d.id ? "Tâche enregistrée." : "Tâche ajoutée." };
}

async function insertTask(ctx: AppContext, values: Omit<typeof projectTasks.$inferInsert, "businessId" | "createdByMemberId" | "position">) {
  const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${projectTasks.position}), -1)::int + 1` }).from(projectTasks).where(eq(projectTasks.projectId, values.projectId));
  return db.insert(projectTasks).values({ createdByMemberId: ctx.member.id, ...values, businessId: ctx.business.id, position: n }).onConflictDoNothing().returning({ id: projectTasks.id });
}

const quickSchema = z.object({ id: z.uuid().optional(), projectId: z.uuid(), text: z.string().trim().min(1).max(500), assigneeId: z.uuid().nullable().optional(), dueDate: z.iso.date().nullable().optional(), priority: z.number().int().min(1).max(4).optional() });

/** Ajout rapide dans un projet : « Appeler Marc demain 14h urgent @Lucas ». */
export async function addProjectTask(input: z.input<typeof quickSchema>): Promise<Result> {
  const { ctx, error } = await member({ project: String(input?.projectId) });
  if (error) return error;
  const v = quickSchema.safeParse(input);
  if (!v.success) return { ok: false, error: "Écrivez la tâche." };
  const project = await seenProject(ctx, v.data.projectId);
  if (!project) return { ok: false, error: "Projet introuvable." };
  const q = parseQuickAdd(v.data.text, todayIn(ctx.business.timezone), [{ id: project.id, name: project.name }], [...(await teamOf(ctx.business.id)), ...project.guests].filter((m) => !project.people || project.people.includes(m.id)));
  const assignee = only(project, q.assigneeId ?? v.data.assigneeId ?? null);
  const no = await refused(ctx, project, assignee);
  if (no) return { ok: false, error: no };
  const title = q.title.slice(0, 200);
  const [t] = await insertTask(ctx, { ...(v.data.id ? { id: v.data.id } : {}), projectId: project.id, title, assigneeMemberId: assignee, dueDate: q.dueDate ?? v.data.dueDate ?? null, dueTime: q.dueTime, priority: v.data.priority ?? q.priority, recurrence: q.recurrence });
  if (!t) return { ok: false, error: "Cette tâche est déjà ajoutée." };
  tell(ctx, assignee, title, project.id);
  refresh(ctx);
  return { ok: true, id: t.id };
}

/** La priorité seule, depuis un drapeau. */
export async function setTaskPriority(id: string, priority: number): Promise<Result> {
  const { ctx, error } = await member({ task: String(id) });
  if (error) return error;
  const t = [1, 2, 3, 4].includes(priority) ? await seenTask(ctx, id) : null;
  if (!t) return NOT_FOUND;
  await db.update(projectTasks).set({ priority, updatedAt: new Date() }).where(eq(projectTasks.id, t.id));
  refresh(ctx);
  return { ok: true };
}

/** Une tâche qui se répète, une fois faite, repart « À faire » à sa prochaine échéance. */
export async function moveTask(id: string, status: string): Promise<Result> {
  const { ctx, error } = await member({ task: String(id) });
  if (error) return error;
  const t = isTaskStatus(status) ? await seenTask(ctx, id) : null;
  if (!t) return NOT_FOUND;
  if (status === "done" && t.recurrence && t.dueDate) {
    const next = nextDue(t.dueDate, t.recurrence as Recurrence, todayIn(ctx.business.timezone));
    await db.update(projectTasks).set({ status: "todo", dueDate: next, completedAt: null, updatedAt: new Date() }).where(and(eq(projectTasks.id, t.id), eq(projectTasks.dueDate, t.dueDate)));
    refresh(ctx);
    return { ok: true, message: `Fait ! Prochaine fois : ${new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${next}T12:00:00Z`))}.` };
  }
  const done = await db.update(projectTasks).set({ status, completedAt: status === "done" ? new Date() : null, updatedAt: new Date() }).where(and(eq(projectTasks.id, id), eq(projectTasks.businessId, ctx.business.id))).returning({ id: projectTasks.id });
  if (!done.length) return NOT_FOUND;
  refresh(ctx);
  return { ok: true };
}

/** Confier une tâche de projet à quelqu'un (ou à personne), depuis « Qui fait quoi ». */
export async function assignProjectTask(id: string, memberId: string | null): Promise<Result> {
  const { ctx, error } = await member({ task: String(id) });
  if (error) return error;
  const t = memberId === null || z.uuid().safeParse(memberId).success ? await seenTask(ctx, id) : null;
  if (!t) return NOT_FOUND;
  const no = await refused(ctx, t.project, memberId);
  if (no) return { ok: false, error: no };
  await db.update(projectTasks).set({ assigneeMemberId: memberId, updatedAt: new Date() }).where(eq(projectTasks.id, t.id));
  tell(ctx, memberId, t.title, t.projectId);
  refresh(ctx);
  return { ok: true };
}

export async function deleteTask(id: string): Promise<Result> {
  const { ctx, error } = await member({ task: String(id) });
  if (error) return error;
  const t = await seenTask(ctx, id);
  if (!t) return NOT_FOUND;
  if (ctx.guest && t.createdByMemberId !== ctx.member.id) return { ok: false, error: "Vous pouvez supprimer seulement les tâches que vous avez créées." };
  if (!mayEdit(ctx, t.project) && t.createdByMemberId !== ctx.member.id && t.assigneeMemberId && t.assigneeMemberId !== ctx.member.id) return { ok: false, error: "Seul le responsable ou la personne assignée peut supprimer cette tâche." };
  const refs = await refsBefore(ctx.business.id, { task: t.id });
  await db.delete(projectTasks).where(and(eq(projectTasks.id, id), eq(projectTasks.businessId, ctx.business.id)));
  await dropRefs(refs);
  refresh(ctx);
  return { ok: true, message: "Tâche supprimée." };
}

/* ───────── Temps ───────── */

const timeSchema = z.object({
  projectId: z.uuid(),
  taskId: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  memberId: z.union([z.literal(""), z.uuid()]).optional(),
  day: z.iso.date({ message: "Date invalide." }),
  minutes: z.number().int().min(1, "Indiquez une durée (ex. : 1h30).").max(24 * 60, "24 heures maximum par saisie."),
  note: opt(300),
  billable: z.boolean().default(true),
});

/** Noter du temps : pour soi, ou pour un membre de l'équipe si on est responsable. */
export async function logTime(input: z.input<typeof timeSchema>): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  const v = timeSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  if (!(await seenProject(ctx, d.projectId))) return NOT_FOUND;
  if (d.taskId) {
    const [t] = await db.select({ id: projectTasks.id }).from(projectTasks).where(and(eq(projectTasks.id, d.taskId), eq(projectTasks.projectId, d.projectId)));
    if (!t) return { ok: false, error: "Tâche introuvable." };
  }
  const who = d.memberId && projectRights(ctx).manage ? d.memberId : ctx.member.id;
  if (!(await ownMember(ctx.business.id, who))) return { ok: false, error: "Personne introuvable." };
  const today = todayIn(ctx.business.timezone);
  if (d.day > today) return { ok: false, error: "La date ne peut pas être dans le futur." };
  await db.insert(timeEntries).values({ businessId: ctx.business.id, projectId: d.projectId, taskId: d.taskId, memberId: who, day: d.day, minutes: d.minutes, note: d.note, billable: d.billable });
  refresh(ctx);
  return { ok: true, message: `${fmtMinutes(d.minutes)} ajoutée${d.minutes > 1 ? "s" : ""}.` };
}

export async function deleteTime(id: string): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND;
  const [e] = await db.select({ memberId: timeEntries.memberId, billed: sql<boolean>`not (${unbilled}) and ${timeEntries.billable}` }).from(timeEntries).where(and(eq(timeEntries.id, id), eq(timeEntries.businessId, ctx.business.id)));
  if (!e) return NOT_FOUND;
  if (e.billed) return { ok: false, error: "Ce temps est déjà facturé : supprimez d'abord le brouillon de facture." };
  if (e.memberId !== ctx.member.id && !projectRights(ctx).manage) return { ok: false, error: "Vous ne pouvez supprimer que votre temps." };
  await db.delete(timeEntries).where(and(eq(timeEntries.id, id), eq(timeEntries.businessId, ctx.business.id)));
  refresh(ctx);
  return { ok: true, message: "Temps supprimé." };
}

/**
 * Facturer le temps : un brouillon de facture au client du projet, une ligne par tâche (heures × tarif).
 * Le temps repris est marqué ; si le brouillon est supprimé ou annulé, il redevient « à facturer ».
 */
export async function invoiceProjectTime(projectId: string): Promise<Result> {
  const { ctx, error } = await member();
  if (error) return error;
  if (!projectRights(ctx).invoice) return { ok: false, error: "Vous n'avez pas le droit de créer des factures." };
  const p = await seenProject(ctx, projectId);
  if (!p) return NOT_FOUND;
  if (!p.customerId) return { ok: false, error: "Choisissez d'abord le client du projet (Modifier le projet)." };
  if (!p.hourlyRateCents) return { ok: false, error: "Indiquez d'abord le tarif horaire du projet (Modifier le projet)." };
  // Verrou par projet : deux clics (ou deux onglets) ne facturent pas deux fois le même temps.
  return db.transaction(async (tx) => {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`invoice-time:${p.id}`}))`);
  const rows = await tx
    .select({ id: timeEntries.id, minutes: timeEntries.minutes, taskTitle: projectTasks.title, day: timeEntries.day })
    .from(timeEntries)
    .leftJoin(projectTasks, eq(projectTasks.id, timeEntries.taskId))
    .where(and(eq(timeEntries.projectId, p.id), eq(timeEntries.businessId, ctx.business.id), unbilled));
  if (!rows.length) return { ok: false as const, error: "Aucun temps à facturer sur ce projet." };
  const groups = new Map<string, number>();
  for (const r of rows) groups.set(r.taskTitle ?? "Autres travaux", (groups.get(r.taskTitle ?? "Autres travaux") ?? 0) + r.minutes);
  const seller = await getSellerSettings(ctx.business.id);
  const days = rows.map((r) => r.day).sort();
  const period = days[0] === days.at(-1) ? days[0] : `${days[0]} → ${days.at(-1)}`;
  const today = todayIn(ctx.business.timezone);
  const lines = [...groups].map(([task, mins]) => ({ ...newLine(), desc: `${p.name} — ${task}`, qty: Math.round((mins / 60) * 100) / 100, unit: "heure", price: p.hourlyRateCents / 100, vat: seller.vatRegime === "franchise" ? 0 : 21 }));
  const r = await saveDocument({ docType: "invoice", customerId: p.customerId, issueDate: today, serviceDate: days.at(-1) ?? today, notes: `Temps passé sur « ${p.name} » (${period}).`, lines });
  if (!r.ok || !r.id) return { ok: false as const, error: r.ok ? "Facture impossible." : r.error };
  await tx.update(timeEntries).set({ invoiceId: r.id }).where(and(eq(timeEntries.businessId, ctx.business.id), inArray(timeEntries.id, rows.map((x) => x.id))));
  refresh(ctx);
  return { ok: true as const, message: "Brouillon de facture créé.", url: `/app/factures/${r.id}` };
  });
}
