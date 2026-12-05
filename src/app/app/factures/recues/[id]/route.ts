import { requireContext } from "@/server/context";
import { receivedXml } from "@/server/sales-peppol";

/** Fichier UBL original d'une facture reçue par Peppol (pièce comptable). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "factures" });
  const r = await receivedXml(ctx.business.id, (await params).id);
  if (!r?.xml) return new Response("Introuvable.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const name = (r.number ?? "facture").replace(/[^\w.-]+/g, "_");
  return new Response(r.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.xml"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
