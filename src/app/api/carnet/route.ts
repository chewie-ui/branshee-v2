import { asPaper } from "@/lib/ink";
import { currentContext } from "@/server/context";
import { addPage, notebookOwner, notebookRights } from "@/server/notebook";
import { isLocked } from "@/server/plan";

export const runtime = "nodejs";
const no = (status: number, error: string) => Response.json({ error }, { status });

/** Ajoute une page au carnet d'une fiche. */
export async function POST(req: Request) {
  const ctx = await currentContext();
  if (!ctx) return no(401, "Votre session a expiré. Reconnectez-vous.");
  if (!notebookRights(ctx).manage) return no(403, "Vous n'avez pas le droit d'écrire dans ce carnet.");
  if (await isLocked(ctx.business.id, ctx.business.brand)) return no(402, "Votre essai est terminé : abonnez-vous pour continuer à écrire.");
  const b = (await req.json().catch(() => null)) as { customerId?: unknown; paper?: unknown } | null;
  const c = await notebookOwner(ctx, String(b?.customerId ?? ""));
  if (!c) return no(404, "Fiche introuvable.");
  const p = await addPage(ctx, c.id, asPaper(String(b?.paper ?? "")));
  return p === "full" ? no(409, "Ce carnet est plein (600 pages).") : Response.json(p);
}
