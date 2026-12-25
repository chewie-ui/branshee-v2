import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { chatFiles, chatMessages } from "@/db/schema";
import { parseRange } from "@/lib/training";
import { chatChannelFor } from "@/server/chat";
import { currentContext } from "@/server/context";
import { readPrivateFile } from "@/server/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Fichier d'un message : seulement pour ceux qui voient la discussion. L'iPhone exige les réponses partielles (206) pour le son. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("messagerie")) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const [f] = await db
    .select({ ref: chatFiles.ref, kind: chatFiles.kind, name: chatFiles.name, mime: chatFiles.mime, channelId: chatMessages.channelId })
    .from(chatFiles)
    .innerJoin(chatMessages, eq(chatMessages.id, chatFiles.messageId))
    .where(and(eq(chatFiles.messageId, id), eq(chatFiles.businessId, ctx.business.id), isNull(chatMessages.deletedAt)));
  if (!f || !(await chatChannelFor(ctx, f.channelId))) return new Response(null, { status: 404 });
  const data = await readPrivateFile(f.ref).catch(() => null);
  if (!data) return new Response(null, { status: 404 });
  const range = parseRange(req.headers.get("range"), data.length);
  if (range === null) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.length}` } });
  const { start, end } = range ?? { start: 0, end: data.length - 1 };
  // Un document se télécharge, il ne s'ouvre jamais comme une page du site.
  const attach = f.kind === "file" || new URL(req.url).searchParams.has("dl");
  return new Response(new Uint8Array(data.subarray(start, end + 1)), {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": f.mime, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${attach ? "attachment" : "inline"}; filename="fichier"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      "Cache-Control": "private, max-age=604800, immutable",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${data.length}` } : {}),
    },
  });
}
