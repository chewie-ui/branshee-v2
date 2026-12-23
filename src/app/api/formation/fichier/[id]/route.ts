import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { trainingFiles } from "@/db/schema";
import { CHUNK, parseRange } from "@/lib/training";
import { currentContext } from "@/server/context";
import { isLocked } from "@/server/plan";
import { boardOf } from "@/server/routines";
import { trainingManager } from "@/server/training";
import { dropFiles, inspectFile, streamFile, writeChunk } from "@/server/training-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/;

/** Lecture d'une vidéo ou d'une photo : réservée à l'équipe. L'iPhone exige les réponses partielles (206). */
export async function GET(req: Request, { params }: Params) {
  // Une personne de l'équipe, ou la tablette du lieu de travail (lien secret).
  const access = new URL(req.url).searchParams.get("acces");
  const board = access ? await boardOf(access) : null;
  const ctx = access ? null : await currentContext();
  const businessId = access ? (board?.guides ? board.id : null) : ctx?.canApp("formation") ? ctx.business.id : null;
  if (!businessId) return new Response(null, { status: 401 });
  const { id } = await params;
  const [f] = UUID.test(id) ? await db.select().from(trainingFiles).where(and(eq(trainingFiles.id, id), eq(trainingFiles.businessId, businessId), eq(trainingFiles.ready, true))) : [];
  if (!f?.mime) return new Response(null, { status: 404 });
  const range = parseRange(req.headers.get("range"), f.size);
  if (range === null) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${f.size}` } });
  const { start, end } = range ?? { start: 0, end: f.size - 1 };
  return new Response(streamFile(f.id, start, end), {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": f.mime, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline",
      // Le fichier d'une adresse ne change jamais ; gardé sur l'appareil de la personne, jamais dans un cache partagé.
      "Cache-Control": "private, max-age=604800, immutable",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${f.size}` } : {}),
    },
  });
}

/** Réception d'un morceau (`?debut=`). Une coupure reprend là où le serveur s'est arrêté : il répond 409 avec `received`. */
export async function PUT(req: Request, { params }: Params) {
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("formation") || !trainingManager(ctx) || ctx.impersonating) return Response.json({ error: "Accès refusé." }, { status: 403 });
  if (await isLocked(ctx.business.id, ctx.business.brand)) return Response.json({ error: "Votre espace est en lecture seule." }, { status: 403 });
  const { id } = await params;
  const from = Number(new URL(req.url).searchParams.get("debut"));
  if (!UUID.test(id) || !Number.isInteger(from) || from < 0) return Response.json({ error: "Demande invalide." }, { status: 400 });
  if (Number(req.headers.get("content-length") ?? 0) > CHUNK) return Response.json({ error: "Morceau trop gros." }, { status: 413 });
  const mine = and(eq(trainingFiles.id, id), eq(trainingFiles.businessId, ctx.business.id), eq(trainingFiles.ready, false));
  const [f] = await db.select().from(trainingFiles).where(mine);
  if (!f) return Response.json({ error: "Envoi introuvable." }, { status: 404 });
  if (f.received !== from) return Response.json({ received: f.received }, { status: 409 });
  const data = new Uint8Array(await req.arrayBuffer());
  if (!data.length || data.length > CHUNK || from + data.length > f.size) return Response.json({ error: "Morceau invalide." }, { status: 400 });
  await writeChunk(id, from, data);
  const received = from + data.length;
  // Deux envois du même morceau : un seul fait avancer le compteur.
  const [ok] = await db.update(trainingFiles).set({ received }).where(and(mine, eq(trainingFiles.received, from))).returning({ id: trainingFiles.id });
  if (!ok) return Response.json({ received }, { status: 409 });
  if (received < f.size) return Response.json({ received });
  const { mime, hevc } = await inspectFile(id, f.kind, f.size);
  if (!mime) {
    await dropFiles(ctx.business.id, [id]);
    return Response.json({ error: f.kind === "video" ? "Ce fichier n'est pas une vidéo lisible (MP4, MOV ou WebM)." : "Ce fichier n'est pas une photo lisible (JPG, PNG ou WebP)." }, { status: 415 });
  }
  await db.update(trainingFiles).set({ ready: true, mime }).where(eq(trainingFiles.id, id));
  return Response.json({ received, ready: true, hevc });
}
