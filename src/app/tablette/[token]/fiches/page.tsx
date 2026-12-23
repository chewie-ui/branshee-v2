import { and, asc, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { GuideList } from "@/components/training/guide-list";
import { db } from "@/db";
import { trainingGuides as g } from "@/db/schema";
import { boardOf } from "@/server/routines";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await boardOf(token);
  if (!b?.guides) notFound();
  const rows = await db.select({ id: g.id, title: g.title, category: g.category, summary: g.summary, posterId: g.posterId, videoId: g.videoId, videoSeconds: g.videoSeconds, steps: sql<number>`jsonb_array_length(${g.steps})` }).from(g).where(and(eq(g.businessId, b.id), eq(g.published, true))).orderBy(asc(g.category), asc(g.title));
  return <GuideList guides={rows.map((r) => ({ ...r, published: true, learned: false, before: false }))} manager base={`/tablette/${token}/fiches`} access={token} />;
}
