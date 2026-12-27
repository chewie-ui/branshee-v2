import "server-only";
import type { DocParty } from "@/components/invoicing/invoice-document";
import { docSeller } from "@/lib/invoicing";
import { invoicePdf } from "@/server/invoice-pdf";
import { customerOptions, getSellerSettings, paymentQr, relatedDocuments, type getDocument } from "@/server/invoicing";

/** Le PDF d'une facture, note de crédit ou devis, tel que le client le reçoit. */
export async function documentPdf(businessId: string, d: NonNullable<Awaited<ReturnType<typeof getDocument>>>) {
  const [settings, customers, rel, qr] = await Promise.all([getSellerSettings(businessId), customerOptions(businessId), relatedDocuments(businessId, d), paymentQr(d)]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { saved: _saved, ...current } = settings;
  const c = customers.find((x) => x.id === d.customerId);
  const client: DocParty | null = d.client ?? (c ? { name: c.company || c.name, contact: c.company ? c.name : "", street: c.street ?? "", zip: c.postalCode ?? "", city: c.city ?? "", country: c.country ?? "", vat: c.vatNumber ?? "" } : null);
  return invoicePdf({ doc: { ...d, related: rel.linked }, seller: docSeller(d, current), client, qr });
}
