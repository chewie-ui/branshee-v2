import "server-only";
import { REVIEW_EMAIL } from "@/lib/review-account";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Signup = { id: string; email: string; name: string | null; createdAt: Date; businessId: string | null; business: string | null; type: string | null; city: string | null; countryCode: string | null; phone: string | null; services: number; appointments: number; documents: number };

/** Les derniers professionnels inscrits (sans la démo ni les clients), avec leur première entreprise si elle existe. */
export async function recentSignups(limit = 12): Promise<Signup[]> {
  const rows = await db.execute<Omit<Signup, "createdAt"> & { createdAt: string | Date }>(sql`
    select u.id, u.email, u.full_name as name, u.created_at as "createdAt", b.id as "businessId", b.name as business, b.business_type as type, b.city, b.country_code as "countryCode",
      coalesce(nullif(b.phone, ''), nullif(u.phone, '')) as phone,
      (select count(*)::int from services s where s.business_id = b.id) as services,
      (select count(*)::int from appointments a where a.business_id = b.id and a.kind = 'appointment') as appointments,
      (select count(*)::int from sales_documents d where d.business_id = b.id) as documents
    from users u
    left join lateral (select * from businesses x where x.owner_id = u.id and x.deleted_at is null order by x.created_at limit 1) b on true
    where not u.is_demo and u.email <> ${REVIEW_EMAIL} and not u.is_superadmin and coalesce(u.signup_intent, 'pro') <> 'client'
      and (b.id is not null or not exists (select 1 from members m where m.user_id = u.id))
    order by u.created_at desc limit ${limit}`);
  return [...rows].map((r) => ({ ...r, createdAt: new Date(r.createdAt) }));
}
