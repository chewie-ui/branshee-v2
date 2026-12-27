import { requireContext } from "@/server/context";
import { documentPdf } from "@/server/document-pdf";
import { pdfFileName } from "@/server/invoice-pdf";
import { getDocument } from "@/server/invoicing";

/** Téléchargement du PDF d'une facture, note de crédit ou devis (équipe de l'entreprise). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "factures" });
  const d = await getDocument(ctx.business.id, (await params).id);
  if (!d) return new Response("Introuvable", { status: 404 });
  const buf = await documentPdf(ctx.business.id, d);
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(pdfFileName(d))}`, "Cache-Control": "private, no-store" } });
}
