import "server-only";
import { and, asc, count, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, customers, salesDocuments } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import { formatEuros } from "@/lib/format";
import { chatOverview } from "@/server/chat";
import type { AppContext } from "@/server/context";
import { tasksFor } from "@/server/todos";

/** Une ligne de « À faire » : l'app concernée, ce qu'il faut faire, et la page où le faire. */
export type HomeTodo = { app: string; title: string; sub: string; href: string };

const many = (n: number, one: string, more: string) => (n > 1 ? more.replace("{n}", String(n)) : one);

/**
 * Accueil : ce qui attend la personne (trois lignes au plus, le plus pressé d'abord) et la pastille de chaque app.
 * Rien d'inventé : une app sans rien à faire n'apparaît pas. Chaque lecture échoue seule, l'accueil s'affiche toujours.
 */
export async function homeBrief(ctx: AppContext, apps: Set<string>, start: HomeTodo[] = []): Promise<{ todo: HomeTodo[]; badges: Record<string, number> }> {
  const b = ctx.business.id, today = todayIn(ctx.business.timezone);
  const safe = <T,>(on: boolean, run: () => Promise<T>) => (on ? run().catch((e: unknown) => { console.error("[accueil]", e instanceof Error ? e.message : e); return null; }) : Promise.resolve(null));
  const [asks, late, tasks, chat] = await Promise.all([
    safe(apps.has("rdv") && ctx.can("appointments.manage"), () => db.select({ n: count() }).from(appointments).where(and(eq(appointments.businessId, b), eq(appointments.kind, "appointment"), eq(appointments.status, "pending"), sql`${appointments.startsAt} > now()`))),
    safe(apps.has("compta") && ctx.can("invoices.view"), () => db.select({ n: count(), cents: sql<number>`coalesce(sum(${salesDocuments.ttcCents}), 0)::int` }).from(salesDocuments).where(and(eq(salesDocuments.businessId, b), eq(salesDocuments.docType, "invoice"), eq(salesDocuments.status, "sent"), lt(salesDocuments.dueDate, today)))),
    safe(apps.has("taches"), () => tasksFor(ctx, { kind: "today" }, today, false).then((r) => r.top)),
    safe(apps.has("messagerie"), () => chatOverview(ctx).then((r) => r.channels.reduce((n, c) => n + c.unread, 0))),
  ]);
  const todo: HomeTodo[] = [], badges: Record<string, number> = {};
  const nAsk = asks?.[0]?.n ?? 0, inv = late?.[0], nTask = tasks?.length ?? 0, nChat = chat ?? 0;
  if (nAsk) { badges.rdv = nAsk; todo.push({ app: "rdv", title: many(nAsk, "1 demande de rendez-vous", "{n} demandes de rendez-vous"), sub: "À accepter ou à refuser", href: "/app/demandes" }); }
  if (inv?.n) { badges.compta = inv.n; todo.push({ app: "compta", title: many(inv.n, "1 facture en retard", "{n} factures en retard"), sub: `${formatEuros(inv.cents)} à encaisser`, href: "/app/factures/liste" }); }
  if (nTask) { badges.taches = nTask; todo.push({ app: "taches", title: nTask === 1 ? tasks![0]!.title : `${nTask} tâches aujourd'hui`, sub: nTask === 1 ? "Une tâche aujourd'hui" : tasks![0]!.title, href: "/app/taches" }); }
  if (nChat) { badges.messagerie = nChat; todo.push({ app: "messagerie", title: many(nChat, "1 message non lu", "{n} messages non lus"), sub: "De votre équipe", href: "/app/messagerie" }); }
  return { todo: [...todo, ...start].slice(0, 3), badges };
}

/** Premiers pas d'une entreprise qui démarre : seulement ce qui n'a jamais été fait. */
export async function firstSteps(ctx: AppContext, apps: Set<string>): Promise<HomeTodo[]> {
  const b = ctx.business.id, out: HomeTodo[] = [];
  const none = async (q: Promise<unknown[]>) => !(await q.catch(() => [1])).length;
  const [client, invoice] = await Promise.all([
    apps.has("clients") && ctx.can("customers.manage") ? none(db.select({ id: customers.id }).from(customers).where(eq(customers.businessId, b)).limit(1)) : false,
    apps.has("compta") && ctx.can("invoices.manage") ? none(db.select({ id: salesDocuments.id }).from(salesDocuments).where(and(eq(salesDocuments.businessId, b), eq(salesDocuments.docType, "invoice"), isNull(salesDocuments.cancelledAt))).orderBy(asc(salesDocuments.createdAt)).limit(1)) : false,
  ]);
  if (client) out.push({ app: "clients", title: "Ajoutez votre premier client", sub: "Son nom suffit pour commencer", href: "/app/clients?nouveau=1" });
  if (invoice) out.push({ app: "compta", title: "Créez votre première facture", sub: "On vous guide pas à pas", href: "/app/factures/nouvelle" });
  return out;
}
