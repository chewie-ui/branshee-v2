import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, QrCode } from "lucide-react";
import { LearnedButton, Quantities, StepList, Tips } from "@/components/training/guide-view";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { guideOf, guidesFor, trainingManager } from "@/server/training";

export const generateMetadata = appMetadata("Fiche · Formation");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "formation" });
  const g = await guideOf(ctx, (await params).id);
  if (!g) notFound();
  const manager = trainingManager(ctx);
  const all = manager ? [] : await guidesFor(ctx);
  const mine = all.find((x) => x.id === g.id), next = all.find((x) => !x.learned && x.id !== g.id);
  const file = (id: string) => `/api/formation/fichier/${id}`;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <Link href="/app/formation" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-4" aria-hidden="true" />{t("Fiches")}</Link>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-[1_1_16rem]">
            {g.category ? <p className="text-sm font-medium text-muted">{g.category}</p> : null}
            <h1 className="text-3xl font-semibold tracking-tight break-words">{g.title}</h1>
            {!g.published ? <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted"><Badge>{t("Brouillon")}</Badge>{t("L'équipe ne la voit pas encore.")}</p> : null}
          </div>
          {manager ? (
            <div className="flex gap-2">
              {g.published ? <ButtonLink href={`/imprimer/formation/${g.id}`} target="_blank" variant="secondary" className="h-11" icon={<QrCode className="size-4" aria-hidden="true" />}>{t("QR code")}</ButtonLink> : null}
              <ButtonLink href={`/app/formation/${g.id}/modifier`} variant="secondary" className="h-11" icon={<Pencil className="size-4" aria-hidden="true" />}>{t("Modifier")}</ButtonLink>
            </div>
          ) : null}
        </div>
      </header>
      {g.videoId ? <video src={file(g.videoId)} poster={g.posterId ? file(g.posterId) : undefined} controls playsInline preload="metadata" className="aspect-video max-h-[75dvh] w-full rounded-2xl bg-black object-contain" /> : null}
      {g.items.length ? <Quantities qty={g.yieldQty} unit={g.yieldUnit ?? ""} items={g.items} /> : null}
      {g.steps.length ? <StepList steps={g.steps} /> : null}
      {g.tips ? <Tips text={g.tips} /> : null}
      {!manager ? <LearnedButton key={`${g.id}-${g.version}`} id={g.id} learned={!!mine?.learned} next={next ? { id: next.id, title: next.title } : null} /> : null}
    </div>
  );
}
