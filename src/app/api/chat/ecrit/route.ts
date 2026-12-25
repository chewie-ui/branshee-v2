import { rateLimit } from "@/server/auth/rate-limit";
import { chatChannelFor, tellChannel } from "@/server/chat";
import { currentContext } from "@/server/context";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** « … est en train d'écrire » : prévient les écrans ouverts sur la discussion, sans rien enregistrer. */
export async function POST(req: Request) {
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("messagerie") || ctx.impersonating) return new Response(null, { status: 403 });
  if (!rateLimit(`chat-typing:${ctx.member.id}`, 40, 60_000).ok) return new Response(null, { status: 429 });
  const b = (await req.json().catch(() => null)) as { c?: unknown } | null;
  const c = await chatChannelFor(ctx, String(b?.c ?? ""));
  if (!c) return new Response(null, { status: 404 });
  await tellChannel(c, { k: "typing", w: ctx.member.id });
  return new Response(null, { status: 204 });
}
