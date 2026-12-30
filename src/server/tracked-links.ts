import "server-only";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { trackedLinks, trackedLinkViews } from "@/db/schema";
import { feedViews } from "@/lib/tracked-links";

const CHANNEL = process.env.YOUTUBE_CHANNEL_ID || "UCzEhRLFhXQdafllgnaE92CA";
/** Le jour d'ici, pas celui de Londres. */
const DAY = sql`(now() at time zone 'Europe/Brussels')::date`;

export async function saveViews(linkId: string, views: number) {
  await db.insert(trackedLinkViews).values({ linkId, day: DAY as unknown as string, views }).onConflictDoUpdate({ target: [trackedLinkViews.linkId, trackedLinkViews.day], set: { views, updatedAt: new Date() } });
}

/** Relève les vues des vidéos YouTube suivies, une fois par heure au plus. Flux public : aucune clé. */
export async function refreshVideoViews(maxAgeMinutes = 55): Promise<number> {
  const links = await db.select({ id: trackedLinks.id, videoId: trackedLinks.videoId }).from(trackedLinks).where(and(eq(trackedLinks.network, "youtube"), isNotNull(trackedLinks.videoId), isNull(trackedLinks.archivedAt)));
  if (!links.length) return 0;
  const [{ stale }] = await db.execute<{ stale: boolean }>(sql`select exists (select 1 from tracked_links l where l.network = 'youtube' and l.video_id is not null and l.archived_at is null and not exists (select 1 from tracked_link_views v where v.link_id = l.id and v.updated_at > now() - make_interval(mins => ${maxAgeMinutes}))) as stale`) as unknown as [{ stale: boolean }];
  if (!stale) return 0;
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(CHANNEL)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Flux YouTube : ${r.status}`);
  const views = feedViews(await r.text());
  let n = 0;
  for (const l of links) {
    const v = views.get(l.videoId!);
    if (v === undefined) continue;
    await saveViews(l.id, v);
    n++;
  }
  return n;
}

export type LinkRow = { id: string; code: string; name: string; network: string; destination: string; videoId: string | null; createdAt: string; views: number | null; clicks: number; real: number; day1: number; day7: number; signups: number; businesses: number; paying: number };
export type LinkDay = { linkId: string; day: string; views: number | null; clicks: number; signups: number };

/** Vues, visites, inscriptions et abonnés de chaque lien, puis le détail jour par jour (30 jours). */
export async function trackedStats(): Promise<{ links: LinkRow[]; days: LinkDay[] }> {
  const visits = sql`from page_views p where p.campaign = l.code and p.created_at >= l.created_at - interval '1 day'`;
  const users = sql`from users u where u.acquisition->>'campaign' = l.code and not u.is_demo and not u.is_superadmin and coalesce(u.signup_intent, 'pro') <> 'client'`;
  const [links, days] = await Promise.all([
    db.execute<LinkRow>(sql`
      select l.id::text, l.code, l.name, l.network, l.destination, l.video_id as "videoId", l.created_at::text as "createdAt",
        (select v.views from tracked_link_views v where v.link_id = l.id order by v.day desc limit 1) as views,
        (select count(distinct p.visitor_id)::int ${visits}) as clicks,
        (select count(distinct p.visitor_id)::int ${visits} and p.engaged) as real,
        (select count(distinct p.visitor_id)::int ${visits} and p.created_at > now() - interval '1 day') as day1,
        (select count(distinct p.visitor_id)::int ${visits} and p.created_at > now() - interval '7 days') as day7,
        (select count(*)::int ${users}) as signups,
        (select count(*)::int ${users} and exists (select 1 from businesses b where b.owner_id = u.id and b.deleted_at is null)) as businesses,
        (select count(*)::int ${users} and exists (select 1 from subscriptions s where s.user_id = u.id and s.stripe_subscription_id is not null and s.status = 'active')) as paying
      from tracked_links l where l.archived_at is null order by l.created_at desc limit 200`),
    db.execute<LinkDay>(sql`
      select l.id::text as "linkId", to_char(d, 'YYYY-MM-DD') as day,
        (select v.views from tracked_link_views v where v.link_id = l.id and v.day = d::date) as views,
        (select count(distinct p.visitor_id)::int from page_views p where p.campaign = l.code and (p.created_at at time zone 'Europe/Brussels')::date = d::date) as clicks,
        (select count(*)::int ${users} and (u.created_at at time zone 'Europe/Brussels')::date = d::date) as signups
      from tracked_links l cross join lateral generate_series(greatest((l.created_at at time zone 'Europe/Brussels')::date, ${DAY} - 29)::timestamp, ${DAY}::timestamp, interval '1 day') d
      where l.archived_at is null order by d desc`),
  ]);
  return { links: [...links], days: [...days] };
}
