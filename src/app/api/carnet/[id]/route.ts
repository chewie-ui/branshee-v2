import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notebookPages } from "@/db/schema";
import { asPaper, strokesSchema } from "@/lib/ink";
import { currentContext } from "@/server/context";
import { inkOf, notebookRights, pageOf, savePage } from "@/server/notebook";
import { logRecordAccess } from "@/server/physio";
import { isLocked } from "@/server/plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
type P = { params: Promise<{ id: string }> };
const MAX = 3_000_000;

async function writer() {
  const ctx = await currentContext();
  if (!ctx) return no(401, "Votre session a expiré. Reconnectez-vous.");
  if (!notebookRights(ctx).manage) return no(403, "Vous n'avez pas le droit d'écrire dans ce carnet.");
  if (await isLocked(ctx.business.id, ctx.business.brand)) return no(402, "Votre essai est terminé : abonnez-vous pour continuer à écrire.");
  return ctx;
}

/** Les traits d'une page. */
export async function GET(_req: Request, { params }: P) {
  const ctx = await currentContext();
  if (!ctx) return no(401, "Votre session a expiré. Reconnectez-vous.");
  const p = notebookRights(ctx).view ? await pageOf(ctx, (await params).id) : null;
  if (!p) return no(404, "Page introuvable.");
  try {
    return Response.json({ id: p.id, date: p.date, paper: asPaper(p.paper), rev: p.rev, strokes: inkOf(p) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return no(500, "Cette page est illisible : contactez-nous.");
  }
}

export async function PUT(req: Request, { params }: P) {
  const ctx = await writer();
  if (ctx instanceof Response) return ctx;
  const text = await req.text();
  if (text.length > MAX) return no(413, "Cette page est trop remplie. Continuez sur une nouvelle page.");
  let b: { rev?: unknown; paper?: unknown; strokes?: unknown };
  try { b = JSON.parse(text); } catch { return no(400, "Page illisible."); }
  const s = strokesSchema.safeParse(b?.strokes);
  if (!s.success || !Number.isInteger(b.rev)) return no(400, "Page illisible.");
  const r = await savePage(ctx, (await params).id, b.rev as number, s.data, asPaper(String(b.paper ?? "")));
  if (r === null) return no(404, "Cette page a été supprimée.");
  return r === "conflict" ? no(409, "Cette page a été modifiée sur un autre appareil.") : Response.json({ rev: r });
}

export async function DELETE(_req: Request, { params }: P) {
  const ctx = await writer();
  if (ctx instanceof Response) return ctx;
  const p = await pageOf(ctx, (await params).id);
  if (!p) return no(404, "Page introuvable.");
  await db.delete(notebookPages).where(eq(notebookPages.id, p.id));
  await logRecordAccess(ctx, p.customerId, "edit", "Page du carnet supprimée");
  return Response.json({ ok: true });
}
