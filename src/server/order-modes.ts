import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type OrderModes = { table: boolean; counter: boolean; online: boolean; /** Livre à domicile (pas seulement à emporter). */ drivers: boolean; /** Commandes en ligne pas encore remises : leur page reste au menu. */ pending: boolean };

/** Où les clients de cette entreprise commandent : à table (QR codes), au comptoir (borne), en ligne (livraison ou à emporter). */
export const orderModes = cache(async (businessId: string): Promise<OrderModes> => {
  const [row] = await db.execute<OrderModes>(sql`
    select coalesce((b.onboarding->>'orderTables')::boolean, exists (select 1 from dining_tables t where t.business_id = b.id)) as "table",
      exists (select 1 from order_kiosks k where k.business_id = b.id and k.token is not null) as "counter",
      coalesce(d.enabled, false) and not (coalesce(b.onboarding->'hiddenApps', '[]'::jsonb) @> '["livraison"]'::jsonb) as "online",
      coalesce(d.delivery, false) as "drivers",
      exists (select 1 from deliveries x join table_orders o on o.id = x.order_id where x.business_id = b.id and o.status in ('new', 'preparing', 'ready') and o.created_at > now() - interval '24 hours') as "pending"
    from businesses b left join delivery_settings d on d.business_id = b.id where b.id = ${businessId}`);
  return row ?? { table: false, counter: false, online: false, drivers: false, pending: false };
});

/** Activer la vente en ligne la rouvre aussi si l'application Livraison était rangée avant la réunion des deux. */
export const showDelivery = (businessId: string) =>
  db.execute(sql`update businesses set onboarding = jsonb_set(onboarding, '{hiddenApps}', coalesce(onboarding->'hiddenApps', '[]'::jsonb) - 'livraison') where id = ${businessId} and onboarding->'hiddenApps' @> '["livraison"]'::jsonb`);
