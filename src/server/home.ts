import "server-only";
import { and, asc, count, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, customers, salesDocuments } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import { eur } from "@/lib/orders";
import { tr } from "@/lib/i18n/app";
import { chatOverview } from "@/server/chat";
import type { AppContext } from "@/server/context";
import { byPriority } from "@/lib/todos";
import { projectTodos } from "@/server/projects";
import { tasksFor } from "@/server/todos";
import { todayBoard } from "@/server/routines";
import { toLearn } from "@/server/training";

/** Une ligne de « À faire » : l'application concernée, ce qu'il faut faire, et la page où le faire. */
export type HomeTodo = { app: string; title: string; sub: string; href: string };

/**
 * Accueil : ce qui attend la personne (trois lignes au plus, le plus pressé d'abord) et la pastille de chaque application.
 * Rien d'inventé : une application sans rien à faire n'apparaît pas. Chaque lecture échoue seule, l'accueil s'affiche toujours.
 */
export async function homeBrief(ctx: AppContext, apps: Set<string>, start: HomeTodo[] = []): Promise<{ todo: HomeTodo[]; badges: Record<string, number> }> {
  const t = (x: string, v?: Record<string, string | number>) => tr(x, ctx.user.locale ?? "fr", v);
  const many = (n: number, one: string, more: string) => (n > 1 ? t(more, { n }) : t(one));
  const b = ctx.business.id, today = todayIn(ctx.business.timezone);
  const safe = <T,>(on: boolean, run: () => Promise<T>) => (on ? run().catch((e: unknown) => { console.error("[accueil]", e instanceof Error ? e.message : e); return null; }) : Promise.resolve(null));
  const [asks, late, tasks, chat, learn, board] = await Promise.all([
    safe(apps.has("rdv") && ctx.can("appointments.manage"), () => db.select({ n: count() }).from(appointments).where(and(eq(appointments.businessId, b), eq(appointments.kind, "appointment"), eq(appointments.status, "pending"), sql`${appointments.startsAt} > now()`))),
    safe(apps.has("compta") && ctx.can("invoices.view"), () => db.select({ n: count(), cents: sql<number>`coalesce(sum(${salesDocuments.ttcCents}), 0)::int` }).from(salesDocuments).where(and(eq(salesDocuments.businessId, b), eq(salesDocuments.docType, "invoice"), eq(salesDocuments.status, "sent"), lt(salesDocuments.dueDate, today)))),
    safe(apps.has("taches"), () => Promise.all([tasksFor(ctx, { kind: "home" }, today, false), ctx.canApp("projets") ? projectTodos(ctx, "mine") : []]).then(([r, p]) => byPriority([...r.top.map((x) => ({ ...x, completedAt: null })), ...p.filter((x) => (x.dueDate && x.dueDate <= today) || x.priority === 1).map((x) => ({ ...x, completedAt: null }))]))),
    safe(apps.has("messagerie"), () => chatOverview(ctx).then((r) => r.channels.reduce((n, c) => n + c.unread, 0))),
    safe(apps.has("formation"), () => toLearn(ctx)),
    safe(apps.has("taches"), () => todayBoard(b, ctx.business.timezone, t).then((r) => r.rows.filter((x) => !x.done))),
  ]);
  const todo: HomeTodo[] = [], badges: Record<string, number> = {};
  const nAsk = asks?.[0]?.n ?? 0, inv = late?.[0], nTask = tasks?.length ?? 0, nChat = chat ?? 0, nLearn = learn?.length ?? 0, nBoard = board?.length ?? 0;
  if (nAsk) { badges.rdv = nAsk; todo.push({ app: "rdv", title: many(nAsk, "1 demande de rendez-vous", "{n} demandes de rendez-vous"), sub: t("À accepter ou à refuser"), href: "/app/demandes" }); }
  if (inv?.n) { badges.compta = inv.n; todo.push({ app: "compta", title: many(inv.n, "1 facture en retard", "{n} factures en retard"), sub: t("{x} à encaisser", { x: eur(inv.cents) }), href: "/app/factures/liste" }); }
  if (nTask) { badges.taches = nTask; todo.push({ app: "taches", title: nTask === 1 ? tasks![0]!.title : t(tasks!.every((x) => x.dueDate && x.dueDate <= today) ? "{n} tâches aujourd'hui" : "{n} tâches à faire en premier", { n: nTask }), sub: nTask === 1 ? t(tasks![0]!.priority === 1 ? "Très urgent" : "À faire aujourd'hui") : tasks![0]!.title, href: "/app/taches" }); }
  if (nBoard) { badges.taches = nTask + nBoard; todo.push({ app: "taches", title: many(nBoard, "1 routine à faire", "{n} routines à faire"), sub: board![0]!.title, href: "/app/taches/routines" }); }
  if (nChat) { badges.messagerie = nChat; todo.push({ app: "messagerie", title: many(nChat, "1 message non lu", "{n} messages non lus"), sub: t("De votre équipe"), href: "/app/messagerie" }); }
  if (nLearn) { badges.formation = nLearn; todo.push({ app: "formation", title: many(nLearn, "1 fiche à apprendre", "{n} fiches à apprendre"), sub: learn![0]!.title, href: "/app/formation" }); }
  return { todo: [...todo, ...start].slice(0, 3), badges };
}

/** Premiers pas d'une entreprise qui démarre : seulement ce qui n'a jamais été fait. */
export async function firstSteps(ctx: AppContext, apps: Set<string>): Promise<HomeTodo[]> {
  const b = ctx.business.id, out: HomeTodo[] = [];
  const t = (x: string) => tr(x, ctx.user.locale ?? "fr");
  const none = async (q: Promise<unknown[]>) => !(await q.catch(() => [1])).length;
  const [client, invoice] = await Promise.all([
    apps.has("clients") && ctx.can("customers.manage") ? none(db.select({ id: customers.id }).from(customers).where(eq(customers.businessId, b)).limit(1)) : false,
    apps.has("compta") && ctx.can("invoices.manage") ? none(db.select({ id: salesDocuments.id }).from(salesDocuments).where(and(eq(salesDocuments.businessId, b), eq(salesDocuments.docType, "invoice"), isNull(salesDocuments.cancelledAt))).orderBy(asc(salesDocuments.createdAt)).limit(1)) : false,
  ]);
  if (client) out.push({ app: "clients", title: t("Ajoutez votre premier client"), sub: t("Son nom suffit pour commencer"), href: "/app/clients?nouveau=1" });
  if (invoice) out.push({ app: "compta", title: t("Créez votre première facture"), sub: t("Nous vous guidons pas à pas"), href: "/app/factures/nouvelle" });
  return out;
}
