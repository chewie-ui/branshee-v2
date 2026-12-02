import type { StripeInvoiceLike } from "./peppol-stripe";

// 57 € TVAC par trimestre, payée par carte (comme une facture d'abonnement réelle).
export const paidInvoice: StripeInvoiceLike = {
  number: "EZJURKB3-0019", status: "paid", created: 1795780000, due_date: null,
  status_transitions: { finalized_at: 1795780000, paid_at: 1796040000 }, currency: "eur",
  total: 5700, total_excluding_tax: 4711, amount_paid: 5700,
  customer_name: "Cabinet Test", customer_email: "compta@example.be",
  customer_address: { line1: "Rue de la Station 1", postal_code: "1300", city: "Wavre", country: "BE" },
  customer_tax_ids: [{ type: "eu_vat", value: "BE0987654394" }],
  lines: { data: [{ id: "il_1", description: "1 × Branshee Pro (at €57.00 / every 3 months)", amount: 5700, taxes: [{ amount: 989, taxable_amount: 4711, tax_rate_details: { tax_rate: "txr_21" } }], period: { start: 1795780000, end: 1803556000 } }] },
};
