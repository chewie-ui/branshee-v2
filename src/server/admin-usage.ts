import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { AppUse } from "@/lib/usage";

/**
 * Ce qui prouve qu'une application sert vraiment, table par table : seulement ce qu'une personne crée elle-même
 * (jamais les réglages, prestations ou listes posés à l'inscription). Des compteurs et des dates, aucun contenu.
 */
const SOURCES: [app: string, table: string, where?: string][] = [
  ["Rendez-vous", "appointments", "kind = 'appointment'"],
  ["Clients", "customers"],
  ["Factures et devis", "sales_documents"],
  ["Dépenses", "expenses"],
  ["Banque", "bank_transactions"],
  ["Boutique", "shop_orders"],
  ["Commandes", "table_orders"],
  ["Commandes", "menu_items"],
  ["Livraison", "deliveries"],
  ["Caisse", "pos_sales"],
  ["Stock", "products"],
  ["Tâches et projets", "todo_tasks"],
  ["Tâches et projets", "project_tasks"],
  ["Tâches et projets", "time_entries"],
  ["Pointage", "clock_entries"],
  ["Planning", "shifts"],
  ["Congés", "leave_requests"],
  ["Paie", "payroll_entries"],
  ["Messagerie", "chat_messages"],
  ["Site web", "sites"],
  ["Documents", "documents"],
  ["Signature", "external_quotes"],
  ["Avis Google", "review_requests"],
  ["Fidélité", "loyalty_moves"],
  ["Formation", "training_guides"],
  ["Marketing", "campaigns"],
  ["Prospection", "prospects"],
  ["Prospection", "deals"],
  ["Interventions", "interventions"],
  ["Véhicules", "vehicles"],
  ["Exercices", "exercise_plans"],
  ["Dossiers patients", "care_episodes"],
];

/** Usage de chaque application par entreprise, la plus récente d'abord. Sans `ids` : toutes les entreprises réelles. */
export async function businessUsage(ids?: string[]): Promise<Map<string, AppUse[]>> {
  const out = new Map<string, AppUse[]>();
  if (ids && !ids.length) return out;
  const scope: SQL = ids ? sql`business_id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql`true`;
  const parts = SOURCES.map(([app, table, where]) => sql`select business_id b, ${app}::text app, created_at at from ${sql.identifier(table)} where ${scope} ${where ? sql.raw(`and ${where}`) : sql``}`);
  const rows = await db.execute<{ b: string; app: string; count: number; days: number; last: string }>(sql`
    select b::text, app, count(*)::int count, count(distinct (at at time zone 'Europe/Brussels')::date)::int days, max(at) last
    from (${sql.join(parts, sql` union all `)}) x group by 1, 2 order by max(at) desc`);
  for (const r of rows) out.set(r.b, [...(out.get(r.b) ?? []), { app: r.app, count: Number(r.count), days: Number(r.days), last: new Date(r.last) }]);
  return out;
}
