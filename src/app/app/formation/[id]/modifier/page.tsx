import { and, count, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { GuideEditor, type GuideDraft } from "@/components/training/guide-editor";
import { db } from "@/db";
import { trainingReads } from "@/db/schema";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { categoriesOf, guideOf, trainingManager } from "@/server/training";

export const generateMetadata = appMetadata("Modifier la fiche · Formation");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext(undefined, { app: "formation" });
  const g = await guideOf(ctx, (await params).id);
  if (!g) notFound();
  if (!trainingManager(ctx)) redirect(`/app/formation/${g.id}`);
  const [[reads], categories] = await Promise.all([db.select({ n: count() }).from(trainingReads).where(and(eq(trainingReads.guideId, g.id), eq(trainingReads.version, g.version))), categoriesOf(ctx.business.id)]);
  const initial = { id: g.id, title: g.title, category: g.category ?? "", summary: g.summary ?? "", yieldQty: g.yieldQty, yieldUnit: g.yieldUnit ?? "", items: g.items, steps: g.steps, tips: g.tips ?? "", videoId: g.videoId, posterId: g.posterId, videoSeconds: g.videoSeconds, published: g.published } as GuideDraft;
  return <GuideEditor key={g.updatedAt.toISOString()} initial={initial} categories={categories} learnedBy={reads?.n ?? 0} />;
}
