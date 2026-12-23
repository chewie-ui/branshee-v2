import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Quantities, StepList, Tips } from "@/components/training/guide-view";
import { db } from "@/db";
import { trainingGuides } from "@/db/schema";
import { boardOf } from "@/server/routines";

export default async function Page({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const b = await boardOf(token);
  if (!b?.guides || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [g] = await db.select().from(trainingGuides).where(and(eq(trainingGuides.id, id), eq(trainingGuides.businessId, b.id), eq(trainingGuides.published, true)));
  if (!g) notFound();
  const file = (x: string) => `/api/formation/fichier/${x}?acces=${token}`;
  return (
    <div className="space-y-8">
      <header>
        <Link href={`/tablette/${token}/fiches`} className="inline-flex min-h-12 items-center gap-2 text-base font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-5" aria-hidden="true" />Toutes les fiches</Link>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight break-words">{g.title}</h1>
      </header>
      {g.videoId ? <video src={file(g.videoId)} poster={g.posterId ? file(g.posterId) : undefined} controls playsInline preload="metadata" className="aspect-video max-h-[70dvh] w-full rounded-2xl bg-black object-contain" /> : null}
      {g.items.length ? <Quantities qty={g.yieldQty} unit={g.yieldUnit ?? ""} items={g.items} /> : null}
      {g.steps.length ? <StepList steps={g.steps} access={token} /> : null}
      {g.tips ? <Tips text={g.tips} /> : null}
    </div>
  );
}
