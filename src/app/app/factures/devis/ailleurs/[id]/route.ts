import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { externalQuotes } from "@/db/schema";
import { requireContext } from "@/server/context";
import { readPrivateFile } from "@/server/storage";

/** PDF ou photo d'un devis fait ailleurs (déchiffré à la volée). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const [row] = await db.select({ ref: externalQuotes.proofRef, name: externalQuotes.proofName, type: externalQuotes.proofType, proofs: externalQuotes.proofs }).from(externalQuotes).where(and(eq(externalQuotes.id, id), eq(externalQuotes.businessId, ctx.business.id)));
  // ?n=2 : la deuxième page, quand le devis a été ajouté en plusieurs photos.
  const n = Math.max(1, Number(new URL(req.url).searchParams.get("n")) || 1);
  const q = row ? (row.proofs?.length ? row.proofs[n - 1] ?? null : n === 1 ? row : null) : null;
  const data = q?.ref ? await readPrivateFile(q.ref).catch(() => null) : null;
  if (!q || !data) return new Response("Introuvable", { status: 404 });
  const type = q.type === "application/pdf" || q.type?.startsWith("image/") ? q.type : "application/octet-stream";
  const name = (q.name ?? "devis").replace(/[^\w.\- ]+/g, "_");
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
