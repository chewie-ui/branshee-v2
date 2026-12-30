import { notFound } from "next/navigation";
import { Notebook } from "@/components/notebook/notebook";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { notebookOwner, notebookRights, pagesOf } from "@/server/notebook";
import { logRecordAccess } from "@/server/physio";
import { isLocked } from "@/server/plan";
import { navHref } from "@/server/space-url";

export const generateMetadata = appMetadata("Carnet");

/** Carnet manuscrit d'une fiche, en plein écran : on écrit au stylet pendant le rendez-vous. */
export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("customers.view");
  const rights = notebookRights(ctx);
  const c = rights.view ? await notebookOwner(ctx, (await params).id) : null;
  if (!c) notFound();
  const [pages, locked, base] = await Promise.all([pagesOf(ctx, c.id), isLocked(ctx.business.id, ctx.business.brand), navHref(`/app/clients/${c.id}`)]);
  await logRecordAccess(ctx, c.id, "view", "Carnet");
  return <Notebook customer={c} pages={pages} canWrite={rights.manage && !locked} canExport={rights.export} today={todayIn(ctx.business.timezone)} back={base} pdf={`${base}/carnet/pdf`} />;
}
