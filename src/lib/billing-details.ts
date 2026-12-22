import { validEnterpriseNumber } from "@/lib/ubl";

export type PaidDetails = { legalName: string; street: string; zip: string; city: string; country: string; bce: string; vatNumber: string };
type StripeDetails = { name?: string | null; address?: { line1?: string | null; line2?: string | null; postal_code?: string | null; city?: string | null; country?: string | null } | null; tax_ids?: { type: string; value: string | null }[] | null } | null | undefined;

const clean = (v: string | null | undefined, max: number) => String(v ?? "").trim().slice(0, max);
const countryName = (code: string) => { try { return new Intl.DisplayNames(["fr"], { type: "region" }).of(code) ?? code; } catch { return code; } };

export function paidDetails(i: { name?: string | null; street?: string | null; zip?: string | null; city?: string | null; country?: string | null; vat?: string | null }): PaidDetails {
  const vat = clean(i.vat, 30).replace(/[\s.\-]/g, "").toUpperCase();
  const be = /^(?:BE)?([01]\d{9})$/.exec(vat)?.[1] ?? "";
  const bce = be && validEnterpriseNumber(be) ? be : "";
  return { legalName: clean(i.name, 200), street: clean(i.street, 200), zip: clean(i.zip, 20), city: clean(i.city, 100), country: countryName(clean(i.country, 2).toUpperCase() || "BE"), bce, vatNumber: bce ? `BE${bce}` : vat };
}

/** Ce que Stripe a demandé pendant le paiement. */
export function fromStripe(d: StripeDetails): PaidDetails {
  return paidDetails({ name: d?.name, street: [d?.address?.line1, d?.address?.line2].filter(Boolean).join(", "), zip: d?.address?.postal_code, city: d?.address?.city, country: d?.address?.country, vat: d?.tax_ids?.find((x) => x.type === "eu_vat" && x.value)?.value });
}

/** Seulement les cases vides. L'adresse se complète d'un bloc : jamais la rue de l'une avec la ville de l'autre. */
export function fillBlanks(now: PaidDetails, d: PaidDetails): Partial<PaidDetails> {
  const add: Partial<PaidDetails> = {};
  if (!now.legalName && d.legalName) add.legalName = d.legalName;
  if (!now.street && !now.zip && !now.city && d.street) Object.assign(add, { street: d.street, zip: d.zip, city: d.city, country: d.country });
  if (!now.bce && !now.vatNumber && d.vatNumber) Object.assign(add, { bce: d.bce, vatNumber: d.vatNumber });
  return add;
}
