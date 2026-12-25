import { currentContext } from "@/server/context";
import { enterBusiness, safeAppPath } from "@/server/enter-business";

export const dynamic = "force-dynamic";

/** Notification touchée : ouvre l'entreprise concernée, puis la page. En supervision, on ne change pas d'entreprise. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const to = safeAppPath(new URL(req.url).searchParams.get("vers") ?? "/app");
  const ctx = await currentContext();
  const inside = !!ctx && (ctx.business.id === id || (!ctx.impersonating && (await enterBusiness(ctx.user.id, id))));
  // Adresse relative : on reste sur le domaine de la personne. Pas connectée : la page demandée mène à la connexion.
  return new Response(null, { status: 307, headers: { Location: !ctx || inside ? to : "/app", "Cache-Control": "no-store" } });
}
