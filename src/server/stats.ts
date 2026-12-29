import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { ClockBreak } from "@/db/schema/planning";
import { shiftMinutes, todayIn } from "@/lib/planning";
import { PERIOD_COOKIE, asPeriod, metric, rangeOf, type DayRow, type Range, type SectionId } from "@/lib/stats";
import { hoursSummary } from "@/lib/hours";
import { accountingFor, monthlySeries, receivables } from "@/server/accounting";
import { requireContext, type AppContext } from "@/server/context";
import { seesProject } from "@/server/projects";
import { getSellerSettings } from "@/server/invoicing";
import { statsSections } from "@/server/stats-access";
import { timeclockRights } from "@/server/timeclock";

/** Chiffres de l'application Statistiques : uniquement des totaux, calculés sur ce que l'entreprise a déjà encodé. */

const list = async <T extends Record<string, unknown>>(q: SQL) => [...(await db.execute<T>(q))] as T[];
const byDay = (q: SQL) => list<DayRow>(q);
export type Row = { label: string; value: number };
const tzOf = (ctx: AppContext) => ctx.business.timezone || "Europe/Brussels";

/** Droits, période choisie (adresse, sinon dernier choix) et jour d'aujourd'hui pour une page des Statistiques. */
export async function statsPage(section: SectionId | null, search: Promise<{ p?: string }>) {
  const ctx = await requireContext(undefined, { app: "stats" });
  const sections = await statsSections(ctx);
  if (section && !sections.has(section)) redirect("/app/statistiques");
  const today = todayIn(tzOf(ctx));
  const range = rangeOf(asPeriod((await search).p ?? (await cookies()).get(PERIOD_COOKIE)?.value), today);
  return { ctx, sections, today, range };
}

/* ───────── Temps ───────── */

export async function timeStats(ctx: AppContext, r: Range, today: string, memberId: string | null) {
  const b = ctx.business.id;
  const who = memberId ? sql`and e.member_id = ${memberId}` : sql``;
  const inRange = sql`e.business_id = ${b} and e.day between ${r.from}::date and ${r.to}::date ${who}`;
  const [rows, projects, tasks, people, [best], [recent]] = await Promise.all([
    byDay(sql`select e.day::text d, count(*)::int n, sum(e.minutes)::int v from time_entries e where e.business_id = ${b} and e.day between ${r.prevFrom}::date and ${r.to}::date ${who} group by 1`),
    list<Row & { color: string; id: string }>(sql`select p.id, p.name label, p.color, sum(e.minutes)::int value from time_entries e join projects p on p.id = e.project_id where ${inRange} and ${seesProject(ctx, "p")} group by p.id order by 4 desc limit 8`),
    list<Row>(sql`select t.title label, sum(e.minutes)::int value from time_entries e join project_tasks t on t.id = e.task_id join projects p on p.id = t.project_id where ${inRange} and ${seesProject(ctx, "p")} group by t.id order by 2 desc limit 8`),
    memberId ? [] : list<Row>(sql`select m.display_name label, sum(e.minutes)::int value from time_entries e join members m on m.id = e.member_id where ${inRange} group by m.id order by 2 desc limit 12`),
    list<{ d: string; v: number }>(sql`select e.day::text d, sum(e.minutes)::int v from time_entries e where e.business_id = ${b} ${who} group by 1 order by 2 desc, 1 desc limit 1`),
    list<{ day: number; week: number }>(sql`select coalesce(sum(e.minutes) filter (where e.day = ${today}::date), 0)::int as day, coalesce(sum(e.minutes) filter (where e.day >= date_trunc('week', ${today}::date)), 0)::int as week from time_entries e where e.business_id = ${b} and e.day <= ${today}::date ${who}`),
  ]);
  const names = await list<{ id: string; name: string }>(sql`select p.id, p.name from projects p where p.business_id = ${b} and ${seesProject(ctx, "p")}`);
  return { total: metric(rows, r, "v"), daysWorked: rows.filter((x) => x.d >= r.from && x.v > 0).length, projects, tasks, people, best: best ?? null, today: recent?.day ?? 0, week: recent?.week ?? 0, names: Object.fromEntries(names.map((p) => [p.id, p.name])) };
}

/** Tâches terminées : les tâches simples et celles des projets. */
export async function taskStats(ctx: AppContext, r: Range, memberId: string | null) {
  const b = ctx.business.id, tz = tzOf(ctx);
  // Une liste privée reste privée : pour l'équipe, seules les tâches confiées à quelqu'un sont comptées.
  const mine = memberId ? sql`and t.completed_by_member_id = ${memberId}` : sql`and t.assignee_member_id is not null`;
  const mineP = memberId ? sql`and t.assignee_member_id = ${memberId}` : sql``;
  return metric(await byDay(sql`
    select d, sum(n)::int n, 0 v from (
      select (t.completed_at at time zone ${tz})::date::text d, count(*) n from todo_tasks t where t.business_id = ${b} and t.completed_at is not null ${mine} group by 1
      union all
      select (t.completed_at at time zone ${tz})::date::text d, count(*) n from project_tasks t where t.business_id = ${b} and t.completed_at is not null ${mineP} group by 1
    ) x where d >= ${r.prevFrom} group by 1`), r);
}

/* ───────── Argent (mêmes règles que « Mes chiffres ») ───────── */

export async function moneyTotals(ctx: AppContext, r: Range) {
  const { vatRegime } = await getSellerSettings(ctx.business.id);
  const [cur, prev] = await Promise.all([accountingFor(ctx.business.id, r.from, r.to, vatRegime, tzOf(ctx)), accountingFor(ctx.business.id, r.prevFrom, r.prevTo, vatRegime, tzOf(ctx))]);
  const pick = (a: typeof cur) => ({ income: a.salesHt, expenses: a.expenses.ht, profit: a.salesHt - a.expenses.ht });
  return { regime: vatRegime, cur: { ...pick(cur), sources: cur.sources, invoices: cur.invoices.count, categories: cur.expenses.byCategory.map(([label, value]) => ({ label, value })) }, prev: { ...pick(prev), invoices: prev.invoices.count } };
}

export async function moneyStats(ctx: AppContext, r: Range, today: string) {
  const b = ctx.business.id;
  const totals = await moneyTotals(ctx, r);
  const [months, due, clients, [delay], [quotes]] = await Promise.all([
    monthlySeries(b, today, totals.regime, tzOf(ctx)),
    receivables(b, today),
    list<Row>(sql`select s.client->>'name' label, sum(case when s.doc_type = 'credit' then -abs(s.ht_cents) else s.ht_cents end)::int value from sales_documents s where s.business_id = ${b} and s.doc_type in ('invoice', 'credit') and s.number is not null and coalesce(s.client->>'name', '') <> '' and s.issue_date between ${r.from}::date and ${r.to}::date group by 1 having sum(case when s.doc_type = 'credit' then -abs(s.ht_cents) else s.ht_cents end) > 0 order by 2 desc limit 8`),
    list<{ v: number | null }>(sql`select avg(greatest(s.paid_date - s.issue_date, 0))::float8 v from sales_documents s where s.business_id = ${b} and s.doc_type = 'invoice' and s.number is not null and s.paid_date between ${r.from}::date and ${r.to}::date`),
    list<{ sent: number; ok: number; no: number }>(sql`select count(*)::int sent, count(*) filter (where s.status in ('accepted', 'invoiced'))::int ok, count(*) filter (where s.status = 'refused')::int no from sales_documents s where s.business_id = ${b} and s.doc_type = 'quote' and s.status not in ('draft', 'cancelled') and s.issue_date between ${r.from}::date and ${r.to}::date`),
  ]);
  return { ...totals, months, due: { total: due.total, overdue: due.overdue, count: due.rows.length }, clients, delay: delay?.v ?? null, quotes: quotes ?? { sent: 0, ok: 0, no: 0 } };
}

/* ───────── Rendez-vous ───────── */

export async function appointmentStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const local = sql`(a.starts_at at time zone ${tz})`;
  const base = sql`a.business_id = ${b} and a.kind = 'appointment'`;
  const cur = sql`${base} and a.status = 'confirmed' and ${local}::date between ${r.from}::date and ${r.to}::date`;
  const [rows, cancelled, missed, services, days, hours] = await Promise.all([
    byDay(sql`select ${local}::date::text d, count(*)::int n, sum(extract(epoch from a.ends_at - a.starts_at) / 60)::int v from appointments a where ${base} and a.status = 'confirmed' and ${local}::date between ${r.prevFrom}::date and ${r.to}::date group by 1`),
    byDay(sql`select ${local}::date::text d, count(*)::int n, 0 v from appointments a where ${base} and a.status = 'cancelled' and ${local}::date between ${r.prevFrom}::date and ${r.to}::date group by 1`),
    byDay(sql`select ${local}::date::text d, count(*)::int n, 0 v from appointments a where ${base} and a.status = 'confirmed' and a.no_show and ${local}::date between ${r.prevFrom}::date and ${r.to}::date group by 1`),
    list<Row>(sql`select a.service_name label, count(*)::int value from appointments a where ${cur} and coalesce(a.service_name, '') <> '' group by 1 order by 2 desc limit 8`),
    list<{ k: number; n: number }>(sql`select extract(isodow from ${local})::int k, count(*)::int n from appointments a where ${cur} group by 1`),
    list<{ k: number; n: number }>(sql`select extract(hour from ${local})::int k, count(*)::int n from appointments a where ${cur} group by 1 order by 1`),
  ]);
  const first = hours[0]?.k ?? 8, last = hours.at(-1)?.k ?? 18;
  return {
    count: metric(rows, r), minutes: metric(rows, r, "v"), cancelled: metric(cancelled, r), missed: metric(missed, r), services,
    weekdays: Array.from({ length: 7 }, (_, i) => days.find((x) => x.k === i + 1)?.n ?? 0),
    hours: Array.from({ length: last - first + 1 }, (_, i) => ({ h: first + i, n: hours.find((x) => x.k === first + i)?.n ?? 0 })),
  };
}

/* ───────── Clients ───────── */

export async function customerStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const [rows, [total], cities] = await Promise.all([
    byDay(sql`select (c.created_at at time zone ${tz})::date::text d, count(*)::int n, 0 v from customers c where c.business_id = ${b} and c.archived_at is null and (c.created_at at time zone ${tz})::date >= ${r.prevFrom}::date group by 1`),
    list<{ n: number }>(sql`select count(*)::int n from customers c where c.business_id = ${b} and c.archived_at is null`),
    list<Row>(sql`select initcap(trim(c.city)) label, count(*)::int value from customers c where c.business_id = ${b} and c.archived_at is null and coalesce(trim(c.city), '') <> '' group by 1 order by 2 desc limit 8`),
  ]);
  return { fresh: metric(rows, r), total: total?.n ?? 0, cities };
}

/** Clients venus en rendez-vous : combien, combien revenaient, et les plus fidèles. */
export async function visitStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const cur = sql`a.business_id = ${b} and a.kind = 'appointment' and a.status = 'confirmed' and not a.no_show and a.customer_id is not null and (a.starts_at at time zone ${tz})::date between ${r.from}::date and ${r.to}::date and a.starts_at <= now()`;
  const [[seen], top] = await Promise.all([
    list<{ n: number; back: number }>(sql`select count(*)::int n, count(*) filter (where visits > 1 or exists (select 1 from appointments o where o.customer_id = x.customer_id and o.business_id = ${b} and o.status = 'confirmed' and o.kind = 'appointment' and (o.starts_at at time zone ${tz})::date < ${r.from}::date))::int back from (select a.customer_id, count(*) visits from appointments a where ${cur} group by 1) x`),
    list<Row & { id: string }>(sql`select c.id, c.full_name label, count(*)::int value from appointments a join customers c on c.id = a.customer_id where ${cur} group by c.id having count(*) > 1 order by 3 desc, 2 limit 8`),
  ]);
  return { seen: seen?.n ?? 0, back: seen?.back ?? 0, top };
}

/** Une ligne par action pour attirer et garder des clients : avis, fidélité, campagnes, appels. */
export async function growthStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const day = (col: string) => sql`(${sql.raw(col)} at time zone ${tz})::date`;
  const within = (col: string) => sql`${day(col)} between ${r.prevFrom}::date and ${r.to}::date`;
  const rows = (table: string, col: string, more = sql``, n = sql`count(*)`) => byDay(sql`select ${day(col)}::text d, (${n})::int n, 0 v from ${sql.raw(table)} where business_id = ${b} and ${sql.raw(col)} is not null and ${within(col)} ${more} group by 1`);
  const [asked, clicked, stamps, rewards, mails, calls] = await Promise.all([
    rows("review_requests", "sent_at"), rows("review_requests", "google_clicked_at"),
    rows("loyalty_moves", "created_at", sql`and kind = 'stamp'`, sql`sum(greatest(delta, 0))`), rows("loyalty_moves", "created_at", sql`and kind = 'reward'`),
    rows("campaign_recipients", "sent_at", sql`and status = 'sent'`), rows("prospect_calls", "created_at"),
  ]);
  return { asked: metric(asked, r), clicked: metric(clicked, r), stamps: metric(stamps, r), rewards: metric(rewards, r), mails: metric(mails, r), calls: metric(calls, r) };
}

/* ───────── Ventes ───────── */

export async function salesStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const day = sql`(x.created_at at time zone ${tz})::date`;
  const within = sql`x.business_id = ${b} and ${day} between ${r.prevFrom}::date and ${r.to}::date`;
  const cur = sql`x.business_id = ${b} and ${day} between ${r.from}::date and ${r.to}::date`;
  const pos = sql`x.status = 'paid'`, shop = sql`x.status in ('new', 'ready', 'shipped', 'done')`, order = sql`x.status <> 'cancelled'`;
  const [posRows, shopRows, orderRows, products, dishes, hours] = await Promise.all([
    byDay(sql`select ${day}::text d, count(*)::int n, sum(x.total_cents)::int v from pos_sales x where ${within} and ${pos} group by 1`),
    byDay(sql`select ${day}::text d, count(*)::int n, sum(x.total_cents)::int v from shop_orders x where ${within} and ${shop} group by 1`),
    byDay(sql`select ${day}::text d, count(*)::int n, sum(x.total_cents)::int v from table_orders x where ${within} and ${order} group by 1`),
    list<Row>(sql`select l->>'name' label, sum((l->>'qty')::numeric)::float8 value from (select x.lines from pos_sales x where ${cur} and ${pos} union all select x.lines from shop_orders x where ${cur} and ${shop}) s, jsonb_array_elements(s.lines) l where (l->>'qty')::numeric > 0 group by 1 order by 2 desc limit 8`),
    list<Row>(sql`select l->>'name' label, sum((l->>'qty')::numeric)::float8 value from table_orders x, jsonb_array_elements(x.lines) l where ${cur} and ${order} group by 1 order by 2 desc limit 8`),
    list<{ k: number; n: number }>(sql`select k, count(*)::int n from (select extract(hour from x.created_at at time zone ${tz})::int k from pos_sales x where ${cur} and ${pos} union all select extract(hour from x.created_at at time zone ${tz})::int from shop_orders x where ${cur} and ${shop} union all select extract(hour from x.created_at at time zone ${tz})::int from table_orders x where ${cur} and ${order}) h group by 1 order by 1`),
  ]);
  const first = hours[0]?.k ?? 8, last = hours.at(-1)?.k ?? 18;
  return {
    // Une commande à table ou à la borne s'encaisse à la Caisse : elle n'est pas ajoutée au chiffre des ventes, pour ne pas la compter deux fois.
    total: metric([...posRows, ...shopRows], r, "v"), tickets: metric([...posRows, ...shopRows], r), pos: metric(posRows, r, "v"), shop: metric(shopRows, r, "v"),
    orders: metric(orderRows, r), ordersValue: metric(orderRows, r, "v"), products, dishes,
    hours: hours.length ? Array.from({ length: last - first + 1 }, (_, i) => ({ h: first + i, n: hours.find((x) => x.k === first + i)?.n ?? 0 })) : [],
  };
}

/* ───────── Heures de travail ───────── */

/** Heures pointées de toute l'équipe ou d'une personne (`who`) ; sans le droit de voir l'équipe, seulement les siennes. */
export async function hoursStats(ctx: AppContext, r: Range, who?: string | null) {
  const b = ctx.business.id;
  const { viewTeam } = timeclockRights(ctx);
  const mine = (col: string) => (viewTeam ? sql`` : sql`and ${sql.raw(col)} = ${ctx.member.id}`);
  const span = (col: string) => sql`${sql.raw(col)} between ${r.prevFrom}::date and ${r.to}::date`;
  // Les anciens membres restent dans l'historique dès qu'ils ont pointé sur la période.
  const team = await list<{ id: string; name: string }>(sql`select m.id, m.display_name name from members m where m.business_id = ${b} ${mine("m.id")} and ((m.is_active and m.status in ('active', 'invited')) or exists (select 1 from clock_entries e where e.member_id = m.id and ${span("e.day")})) order by 2`);
  const person = team.find((m) => m.id === who) ?? (team.length === 1 ? team[0]! : null);
  const only = (col: string) => (person ? sql`and ${sql.raw(col)} = ${person.id}` : mine(col));
  const [entries, plan] = await Promise.all([
    list<{ memberId: string; day: string; clockIn: number; clockOut: number | null; breaks: ClockBreak[] | null }>(sql`select e.member_id "memberId", e.day::text, (extract(epoch from e.clock_in) * 1000)::float8 "clockIn", (extract(epoch from e.clock_out) * 1000)::float8 "clockOut", e.breaks from clock_entries e where e.business_id = ${b} and ${span("e.day")} ${only("e.member_id")}`),
    list<{ memberId: string; day: string; start: string; end: string; pause: number }>(sql`select s.member_id "memberId", s.day::text, s.start_time::text "start", s.end_time::text "end", s.break_minutes::int pause from shifts s where s.business_id = ${b} and s.day between ${r.from}::date and ${r.to}::date ${only("s.member_id")}`),
  ]);
  const s = hoursSummary(
    entries.map((e) => ({ memberId: e.memberId, day: e.day, clockIn: new Date(e.clockIn), clockOut: e.clockOut === null ? null : new Date(e.clockOut), breaks: e.breaks ?? [] })),
    plan.map((p) => ({ memberId: p.memberId, day: p.day, minutes: shiftMinutes(p.start, p.end, p.pause) })), r, new Date(),
  );
  return { ...s, team, person, viewTeam, names: Object.fromEntries(team.map((m) => [m.id, m.name])) as Record<string, string> };
}

/** Temps noté sur les projets, par projet et par client : à quoi servent les heures. */
export async function hoursUse(ctx: AppContext, r: Range, memberId: string | null) {
  const where = sql`e.business_id = ${ctx.business.id} and e.day between ${r.from}::date and ${r.to}::date ${memberId ? sql`and e.member_id = ${memberId}` : sql``} and ${seesProject(ctx, "p")}`;
  const [projects, clients] = await Promise.all([
    list<Row & { id: string }>(sql`select p.id, p.name label, sum(e.minutes)::int value from time_entries e join projects p on p.id = e.project_id where ${where} group by p.id order by 3 desc limit 8`),
    ctx.can("customers.view") ? list<Row & { id: string }>(sql`select c.id, c.full_name label, sum(e.minutes)::int value from time_entries e join projects p on p.id = e.project_id join customers c on c.id = p.customer_id where ${where} group by c.id order by 3 desc limit 8`) : [],
  ]);
  return { projects, clients };
}

/* ───────── Équipe ───────── */

export async function teamStats(ctx: AppContext, r: Range) {
  const b = ctx.business.id, tz = tzOf(ctx);
  const [appts, tasks] = await Promise.all([
    list<Row>(sql`select m.display_name label, count(*)::int value from appointments a join members m on m.id = a.member_id where a.business_id = ${b} and a.kind = 'appointment' and a.status = 'confirmed' and (a.starts_at at time zone ${tz})::date between ${r.from}::date and ${r.to}::date group by m.id order by 2 desc limit 12`),
    list<Row>(sql`select m.display_name label, sum(x.n)::int value from (select t.completed_by_member_id id, count(*) n from todo_tasks t where t.business_id = ${b} and t.assignee_member_id is not null and (t.completed_at at time zone ${tz})::date between ${r.from}::date and ${r.to}::date group by 1 union all select t.assignee_member_id, count(*) from project_tasks t where t.business_id = ${b} and (t.completed_at at time zone ${tz})::date between ${r.from}::date and ${r.to}::date group by 1) x join members m on m.id = x.id group by m.id order by 2 desc limit 12`),
  ]);
  return { appts, tasks };
}
