import { MAX_FILE } from "@/lib/chat";
import { rateLimit } from "@/server/auth/rate-limit";
import { chatChannelFor, postChatMessage } from "@/server/chat";
import { currentContext } from "@/server/context";
import { isLocked } from "@/server/plan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Photo, vocal ou document envoyé dans une discussion : devient un message. */
export async function POST(req: Request) {
  const no = (error: string, status: number) => Response.json({ ok: false, error }, { status });
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("messagerie")) return no("Accès refusé.", 403);
  if (ctx.impersonating) return no("Action réservée au titulaire du compte (session de supervision).", 403);
  if (await isLocked(ctx.business.id, ctx.business.brand)) return no("Votre espace est en lecture seule.", 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE + 100_000) return no("Fichier trop lourd (8 Mo maximum).", 413);
  if (!rateLimit(`chat:${ctx.member.id}`, 30, 60_000).ok) return no("Vous envoyez trop de messages en peu de temps. Patientez un instant.", 429);
  const f = await req.formData().catch(() => null);
  const file = f?.get("file");
  if (!f || !(file instanceof File)) return no("Envoi interrompu. Réessayez.", 400);
  const c = await chatChannelFor(ctx, String(f.get("c") ?? ""));
  if (!c) return no("Discussion introuvable.", 404);
  if (file.size > MAX_FILE) return no("Fichier trop lourd (8 Mo maximum).", 413);
  const num = (k: string) => { const n = Number(f.get(k)); return Number.isFinite(n) && n > 0 ? n : null; };
  const r = await postChatMessage(ctx, c, {
    body: "", replyToId: String(f.get("reply") ?? "") || null,
    file: { data: Buffer.from(await file.arrayBuffer()), name: file.name, voice: f.get("voice") === "1", seconds: num("seconds"), width: num("width"), height: num("height"), peaks: String(f.get("peaks") ?? "") || null },
  });
  return Response.json(r, { status: r.ok ? 200 : 400 });
}
