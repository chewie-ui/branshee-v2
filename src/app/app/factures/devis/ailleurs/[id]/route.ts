import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { externalQuotes } from "@/db/schema";
import { requireContext } from "@/server/context";
import { readPrivateFile } from "@/server/storage";

/** PDF ou photo d'un devis fait ailleurs (déchiffré à la volée). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const [q] = await db.select({ ref: externalQuotes.proofRef, name: externalQuotes.proofName, type: externalQuotes.proofType }).from(externalQuotes).where(and(eq(externalQuotes.id, id), eq(externalQuotes.businessId, ctx.business.id)));
  const data = q?.ref ? await readPrivateFile(q.ref).catch(() => null) : null;
  if (!q || !data) return new Response("Introuvable", { status: 404 });
  const type = q.type === "application/pdf" || q.type?.startsWith("image/") ? q.type : "application/octet-stream";
  const name = (q.name ?? "devis").replace(/[^\w.\- ]+/g, "_");
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
