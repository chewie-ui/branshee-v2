/**
 * Contrôle des pièces (pur, testé) : les vérifications qu'un comptable fait avant une déclaration,
 * pièce par pièce. Rien n'est deviné : chaque point vient d'une donnée précise, et renvoie à la pièce.
 * « block » = à corriger (les chiffres seraient faux) ; « warn » = à confirmer ; « ok » = vérifié, en ordre.
 */
import { isEuForeignVat } from "./expenses";

export type FindingItem = { label: string; href: string };
export type Finding = { id: string; status: "ok" | "warn" | "block"; title: string; text: string; items?: FindingItem[]; href?: string; cta?: string };

export type ControlInvoice = { id: string; docType: "invoice" | "credit"; number: string; issueDate: string; ttcCents: number; client: { name?: string; contact?: string; street?: string; zip?: string; city?: string; country?: string; vat?: string } | null; peppol: string | null };
export type ControlExpense = { id: string; date: string; supplier: string | null; category: string; amountCents: number; vatCents: number; hasProof: boolean; supplierVat: string | null; invoiceNumber: string | null; reverseCharge: string | null };

export type ControlInput = {
  regime: "assujetti" | "franchise" | "exempt";
  /** Factures et notes de crédit émises dans la période. */
  invoices: ControlInvoice[];
  /** Tous les numéros d'ordre émis, par type et par année (pour repérer un trou). */
  sequences: { docType: "invoice" | "credit"; year: number; seqs: number[] }[];
  /** Dépenses validées de la période. */
  expenses: ControlExpense[];
  /** Chiffre d'affaires hors TVA de l'année civile en cours (franchise). */
  yearSalesHtCents: number;
  year: number;
  peppolLinked: boolean;
};

export const FRANCHISE_LIMIT_CENTS = 25_000_00;
const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
const fr = (d: string) => d.split("-").reverse().join("/");
const s = (n: number, one: string, many: string) => (n > 1 ? many : one);
const clean = (v: string | null | undefined) => String(v ?? "").replace(/[\s.\-]/g, "").toUpperCase();
/** N° de TVA d'un autre pays (deux lettres qui ne sont pas BE). */
export const isForeignVat = (vat: string | null | undefined) => /^[A-Z]{2}/.test(clean(vat)) && !clean(vat).startsWith("BE");
/** N° belge : « BE » + 10 chiffres, ou 10 chiffres seuls. */
export const isBelgianVat = (vat: string | null | undefined) => /^(BE)?[01]\d{9}$/.test(clean(vat));
const PEPPOL_OK = new Set(["sending", "sent", "delivered"]);
const expLabel = (e: ControlExpense) => `${e.supplier?.trim() || e.category} · ${fr(e.date)} · ${eur(e.amountCents)}`;
const invLabel = (i: ControlInvoice) => `${i.docType === "credit" ? "Note de crédit" : "Facture"} ${i.number} · ${String(i.client?.name ?? "client non précisé")} · ${eur(i.ttcCents)}`;
const expHref = (e: ControlExpense) => `/app/depenses/${e.id}`;
const invHref = (i: ControlInvoice) => `/app/factures/${i.id}`;

/** Numéros manquants dans une suite 1..max. */
export function missingSeqs(seqs: number[]): number[] {
  const have = new Set(seqs);
  const max = Math.max(0, ...seqs);
  const out: number[] = [];
  for (let n = 1; n <= max && out.length < 20; n++) if (!have.has(n)) out.push(n);
  return out;
}

export function runControl(i: ControlInput): Finding[] {
  const out: Finding[] = [];
  const asg = i.regime === "assujetti";

  // 1. Numérotation continue (obligation légale : une suite sans trou, par année).
  const gaps = i.sequences.flatMap((q) => missingSeqs(q.seqs).map((n) => `${q.docType === "credit" ? "note de crédit" : "facture"} n° ${n} de ${q.year}`));
  out.push(gaps.length
    ? { id: "numbering", status: "block", title: `Trou dans la numérotation : ${gaps.slice(0, 3).join(", ")}${gaps.length > 3 ? "…" : ""}`, text: "Vos factures doivent se suivre sans numéro manquant. Skydev numérote automatiquement, donc ce cas ne devrait pas arriver : écrivez à l'assistance, on regarde avec vous." }
    : { id: "numbering", status: "ok", title: "Numérotation continue", text: "Vos factures et notes de crédit se suivent sans numéro manquant." });

  // 2. Mentions du client sur les factures émises.
  const noAddress = i.invoices.filter((d) => !d.client || !String(d.client.name ?? "").trim() || !String(d.client.street ?? "").trim() || !String(d.client.zip ?? "").trim() || !String(d.client.city ?? "").trim());
  const companyNoVat = i.invoices.filter((d) => !noAddress.includes(d) && String(d.client?.contact ?? "").trim() && !String(d.client?.vat ?? "").trim());
  if (noAddress.length) out.push({ id: "client", status: "warn", title: `${noAddress.length} ${s(noAddress.length, "facture sans nom ou adresse complète du client", "factures sans nom ou adresse complète du client")}`, text: "Une facture doit porter le nom et l'adresse du client. Une facture émise ne se modifie plus : pour la corriger, faites une note de crédit puis une nouvelle facture avec la fiche du client complétée.", items: noAddress.map((d) => ({ label: invLabel(d), href: invHref(d) })) });
  if (companyNoVat.length) out.push({ id: "client_vat", status: "warn", title: `${companyNoVat.length} ${s(companyNoVat.length, "facture à une société sans son numéro de TVA", "factures à des sociétés sans leur numéro de TVA")}`, text: "Pour une société, le numéro de TVA ou d'entreprise est obligatoire sur la facture (et il sert au listing clients). Complétez la fiche du client pour les prochaines.", items: companyNoVat.map((d) => ({ label: invLabel(d), href: invHref(d) })) });
  if (!noAddress.length && !companyNoVat.length) out.push({ id: "client", status: "ok", title: "Clients complets sur vos factures", text: i.invoices.length ? "Nom, adresse et numéro de TVA des sociétés : tout y est." : "Aucune facture émise sur la période." });

  // 3. Peppol : obligatoire entre entreprises belges (pas pour une activité exemptée article 44).
  if (i.regime !== "exempt") {
    const b2b = i.invoices.filter((d) => isBelgianVat(d.client?.vat) && !PEPPOL_OK.has(d.peppol ?? ""));
    if (b2b.length) out.push({ id: "peppol", status: "warn", title: `${b2b.length} ${s(b2b.length, "facture à une entreprise belge pas partie par Peppol", "factures à des entreprises belges pas parties par Peppol")}`, text: i.peppolLinked ? "Entre entreprises belges, la facture doit partir par Peppol depuis 2026. Ouvrez la facture pour voir pourquoi elle n'est pas partie et la renvoyer." : "Entre entreprises belges, la facture doit partir par Peppol depuis 2026, et un PDF par e-mail ne suffit pas. Reliez Peppol (gratuit, une seule fois), puis renvoyez ces factures.", items: b2b.map((d) => ({ label: invLabel(d), href: invHref(d) })), ...(i.peppolLinked ? {} : { href: "/app/factures/reglages#peppol", cta: "Relier Peppol" }) });
    else out.push({ id: "peppol", status: "ok", title: "Factures aux entreprises belges envoyées par Peppol", text: i.invoices.some((d) => isBelgianVat(d.client?.vat)) ? "Toutes sont parties par Peppol." : "Aucune facture à une entreprise belge sur la période." });
  }

  // 4. Achat à l'étranger sans TVA : la TVA belge est due par vous (autoliquidation).
  const foreign = i.expenses.filter((e) => isForeignVat(e.supplierVat) && e.vatCents === 0 && e.amountCents > 0 && !e.reverseCharge);
  if (foreign.length) out.push({ id: "reverse", status: asg ? "block" : "warn", title: `${foreign.length} ${s(foreign.length, "achat à l'étranger sans TVA à traiter", "achats à l'étranger sans TVA à traiter")}`, text: asg ? "Le fournisseur est étranger et n'a pas facturé de TVA : c'est à vous de la déclarer (autoliquidation), et vous la récupérez en même temps. Ouvrez la dépense et répondez à la question « autoliquidation » : sinon il manque des montants dans votre déclaration." : "Le fournisseur est étranger et n'a pas facturé de TVA. Même sans faire de déclaration TVA périodique, vous devez payer la TVA belge sur cet achat par une déclaration spéciale. Ouvrez la dépense et répondez à la question « autoliquidation » : Comptabilité vous montrera le montant.", items: foreign.map((e) => ({ label: `${expLabel(e)}${isEuForeignVat(e.supplierVat) ? "" : " · hors UE"}`, href: expHref(e) })) });
  else out.push({ id: "reverse", status: "ok", title: "Achats à l'étranger traités", text: "Aucune facture étrangère sans TVA n'attend de réponse." });

  // 5. TVA impossible : plus de 21 % du montant hors TVA.
  const tooMuch = i.expenses.filter((e) => e.vatCents > 0 && e.vatCents > Math.ceil((e.amountCents - e.vatCents) * 0.21) + 2);
  if (tooMuch.length) out.push({ id: "vat_rate", status: "block", title: `${tooMuch.length} ${s(tooMuch.length, "dépense avec une TVA plus haute que 21 %", "dépenses avec une TVA plus haute que 21 %")}`, text: "La TVA encodée dépasse 21 % du montant hors TVA : c'est impossible en Belgique. Le montant de TVA ou le total a sans doute été mal lu. Corrigez la dépense.", items: tooMuch.map((e) => ({ label: `${expLabel(e)} · TVA ${eur(e.vatCents)}`, href: expHref(e) })) });

  // 6. Doublons : même facture du même fournisseur, ou même fournisseur, même jour, même montant.
  const groups = new Map<string, ControlExpense[]>();
  for (const e of i.expenses) {
    const who = (e.supplier ?? "").trim().toLowerCase();
    if (!who || e.amountCents <= 0) continue;
    const key = e.invoiceNumber?.trim() ? `n|${who}|${e.invoiceNumber.trim().toLowerCase()}` : `d|${who}|${e.date}|${e.amountCents}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const dups = [...groups.values()].filter((g) => g.length > 1);
  if (dups.length) out.push({ id: "duplicates", status: "warn", title: `${dups.length} ${s(dups.length, "dépense peut-être encodée deux fois", "dépenses peut-être encodées deux fois")}`, text: "Même fournisseur et même numéro de facture, ou même fournisseur, même jour et même montant. Si c'est bien la même pièce, supprimez-en une : sinon vous récupérez la TVA deux fois.", items: dups.flatMap((g) => g.map((e) => ({ label: expLabel(e), href: expHref(e) }))) });
  else out.push({ id: "duplicates", status: "ok", title: "Pas de dépense en double", text: "Aucune pièce ne semble encodée deux fois." });

  // 7. TVA récupérée sans justificatif (assujetti seulement : les autres ne récupèrent rien).
  if (asg) {
    const noProof = i.expenses.filter((e) => e.vatCents > 0 && !e.hasProof);
    if (noProof.length) out.push({ id: "proof", status: "warn", title: `${noProof.length} ${s(noProof.length, "dépense avec TVA récupérée sans justificatif", "dépenses avec TVA récupérée sans justificatif")}`, text: "Pour récupérer la TVA, il faut une facture à votre nom, à garder 10 ans. Ajoutez la photo ou le PDF de la facture à la dépense. Sans facture, mettez la TVA à 0.", items: noProof.map((e) => ({ label: `${expLabel(e)} · TVA ${eur(e.vatCents)}`, href: expHref(e) })) });
    else out.push({ id: "proof", status: "ok", title: "Un justificatif pour chaque TVA récupérée", text: i.expenses.length ? "Chaque dépense avec TVA a sa pièce jointe." : "Aucune dépense validée sur la période." });
  }

  // 8. Franchise : le plafond annuel de 25 000 € hors TVA.
  if (i.regime === "franchise") {
    const ca = i.yearSalesHtCents;
    if (ca > FRANCHISE_LIMIT_CENTS) out.push({ id: "franchise", status: "block", title: `Plafond de la franchise dépassé : ${eur(ca)} en ${i.year}`, text: "Au-delà de 25 000 € de chiffre d'affaires sur l'année, la franchise n'est plus possible : il faut prévenir l'administration TVA et facturer la TVA. Faites-le sans attendre, avec votre guichet d'entreprises ou un comptable." });
    else if (ca >= FRANCHISE_LIMIT_CENTS * 0.8) out.push({ id: "franchise", status: "warn", title: `Vous approchez du plafond de la franchise : ${eur(ca)} sur 25 000 € en ${i.year}`, text: `Il vous reste ${eur(FRANCHISE_LIMIT_CENTS - ca)} avant de devoir facturer la TVA. Anticipez : au-delà, il faut prévenir l'administration.` });
    else out.push({ id: "franchise", status: "ok", title: `Sous le plafond de la franchise : ${eur(ca)} sur 25 000 € en ${i.year}`, text: "Vous restez dans le régime de la franchise." });
  }

  const rank = { block: 0, warn: 1, ok: 2 } as const;
  return out.sort((a, b) => rank[a.status] - rank[b.status]);
}

export const controlCounts = (f: Finding[]) => ({ block: f.filter((x) => x.status === "block").length, warn: f.filter((x) => x.status === "warn").length, ok: f.filter((x) => x.status === "ok").length });
