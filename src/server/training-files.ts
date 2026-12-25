import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { trainingFiles } from "@/db/schema";
import { sniffVideo } from "@/lib/training";
import { sniffImage } from "@/server/storage";

/** Fichiers de l'application Formation : `STORAGE_DIR/formation/<uuid>`. Lus par morceaux (une vidéo ne tient pas en mémoire). */
const dir = () => join(resolve(process.env.STORAGE_DIR ?? "storage"), "formation");
const pathOf = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Référence invalide.");
  return join(dir(), id);
};

/** Écrit un morceau à sa place exacte. */
export async function writeChunk(id: string, offset: number, data: Uint8Array) {
  await mkdir(dir(), { recursive: true });
  const f = await open(pathOf(id), offset === 0 ? "w" : "r+");
  try { await f.write(data, 0, data.length, offset); } finally { await f.close(); }
}

/** Fichier complet : type réel, et codec HEVC (iPhone « haute efficacité ») que certains téléphones ne lisent pas. */
export async function inspectFile(id: string, kind: string, size: number): Promise<{ mime: string | null; hevc: boolean }> {
  const f = await open(pathOf(id), "r");
  try {
    const read = async (at: number, len: number) => { const b = Buffer.alloc(Math.min(len, Math.max(0, size - at))); await f.read(b, 0, b.length, at); return b; };
    const head = await read(0, 2_000_000);
    if (kind === "photo") return { mime: sniffImage(head), hevc: false };
    const tail = size > 2_000_000 ? await read(size - 2_000_000, 2_000_000) : Buffer.alloc(0);
    return { mime: sniffVideo(head), hevc: [head, tail].some((b) => b.includes("hvc1") || b.includes("hev1")) };
  } finally { await f.close(); }
}

export const streamFile = (id: string, start: number, end: number) => Readable.toWeb(createReadStream(pathOf(id), { start, end })) as ReadableStream;

/** Efface les lignes puis les fichiers. Toujours limité à l'entreprise. */
export async function dropFiles(businessId: string, ids: string[]) {
  if (!ids.length) return;
  const gone = await db.delete(trainingFiles).where(and(eq(trainingFiles.businessId, businessId), inArray(trainingFiles.id, ids))).returning({ id: trainingFiles.id });
  for (const g of gone) await rm(pathOf(g.id), { force: true }).catch(() => {});
}

/** Envois commencés puis abandonnés : effacés après un jour. */
export async function dropAbandoned(businessId: string) {
  const old = await db.select({ id: trainingFiles.id }).from(trainingFiles).where(and(eq(trainingFiles.businessId, businessId), isNull(trainingFiles.guideId), lt(trainingFiles.createdAt, sql`now() - interval '1 day'`)));
  await dropFiles(businessId, old.map((o) => o.id));
}
