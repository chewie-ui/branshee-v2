import { requireContext } from "@/server/context";
import { saleProof } from "@/server/sale-pieces";
import { readPrivateFile } from "@/server/storage";

/** Photo ou PDF d'une facture de vente faite ailleurs (déchiffrée à la volée). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const e = await saleProof(ctx.business.id, id);
  const data = e ? await readPrivateFile(e.ref!).catch(() => null) : null;
  if (!e || !data) return new Response("Introuvable", { status: 404 });
  const type = e.type === "application/pdf" || e.type?.startsWith("image/") ? e.type : "application/octet-stream";
  const name = (e.name ?? "facture").replace(/[^\w.\- ]+/g, "_");
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
