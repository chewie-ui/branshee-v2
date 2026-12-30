import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { notebookPages } from "@/db/schema";
import { asPaper } from "@/lib/ink";
import { requireContext } from "@/server/context";
import { inkOf, notebookOwner, notebookRights } from "@/server/notebook";
import { notebookPdf } from "@/server/notebook-pdf";
import { logRecordAccess } from "@/server/physio";

export const runtime = "nodejs";

/** Le carnet d'une fiche en PDF (pages écrites seulement). L'export est noté dans le journal des accès. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("customers.view");
  const c = notebookRights(ctx).export && notebookRights(ctx).view ? await notebookOwner(ctx, (await params).id) : null;
  if (!c) return new Response("Introuvable", { status: 404 });
  const rows = await db.select().from(notebookPages).where(and(eq(notebookPages.customerId, c.id), eq(notebookPages.businessId, ctx.business.id), isNotNull(notebookPages.inkEnc))).orderBy(asc(notebookPages.position));
  if (!rows.length) return new Response("Ce carnet est vide.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const pdf = await notebookPdf(c.name, rows.map((p) => ({ date: p.date, paper: asPaper(p.paper), strokes: inkOf(p) })));
  await logRecordAccess(ctx, c.id, "export", "Carnet (PDF)");
  const name = `carnet-${c.name}`.normalize("NFD").replace(/[^\w-]+/g, "-").toLowerCase();
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" } });
}
