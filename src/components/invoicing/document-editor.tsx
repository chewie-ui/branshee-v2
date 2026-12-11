"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, ExternalLink, Plus, Send, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { DocDescribe } from "@/components/invoicing/doc-describe";
import { addDays, clientMissing, money, REVERSE_CHARGE, newLine, num, totals, UNITS, VAT_RATES, type DocType, type SalesLine } from "@/lib/invoicing";
import { issueDocument, saveBillingClient, saveCustomerBilling, saveDocument } from "@/server/actions/invoicing";
import type { CustomerOption } from "@/server/invoicing";
import { InvoiceDocument, type DocParty } from "@/components/invoicing/invoice-document";
import { A4Frame } from "@/components/invoicing/a4-frame";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { DecimalInput } from "@/components/ui/decimal-input";
import { useT } from "@/components/app-locale";

type CatalogItem = { id: string; name: string; unit: string; price: number; vat: number; source: "catalogue" | "prestation" };
export type EditorDoc = {
  id?: string;
  docType: DocType;
  status: string;
  number: string | null;
  customerId: string | null;
  issueDate: string;
  serviceDate: string | null;
  dueDate: string | null;
  validUntil: string | null;
  notes: string;
  lines: SalesLine[];
  relatedId?: string | null;
  related?: { number: string | null; issueDate: string } | null;
  appointmentId?: string | null;
  vatOverride?: string | null;
};

const clientParty = (c: CustomerOption | undefined): DocParty | null =>
  c ? { name: c.company || c.name, contact: c.company ? c.name : "", street: c.street ?? "", zip: c.postalCode ?? "", city: c.city ?? "", country: c.country ?? "", vat: c.vatNumber ?? "", email: c.email ?? "" } : null;

/** Éditeur de facture, note de crédit ou devis, avec l'aperçu A4 en direct (repris de Comptoir). */
export function DocumentEditor({ initial, customers: initialCustomers, catalog, seller, missing, clientWord, assist }: { assist?: { voice: boolean } | null; initial: EditorDoc; customers: CustomerOption[]; catalog: CatalogItem[]; seller: DocParty & { vatRegime: string; paymentDays: number }; missing: string[]; clientWord: string }) {
  const t = useT();
  const router = useRouter();
  const [doc, setDoc] = useState<EditorDoc>(initial);
  const [customers, setCustomers] = useState(initialCustomers);
  const [error, setErrorText] = useState<string | null>(null);
  const [fix, setFix] = useState<{ href: string; label: string } | null>(null);
  const setError = (text: string | null, f?: { href: string; label: string }) => { setErrorText(text); setFix(text && f ? f : null); };
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [newClient, setNewClient] = useState(false);
  // Autoliquidation choisie sur ce document (assujetti seulement) : facture sans TVA, avec la mention légale.
  const override = seller.vatRegime === "assujetti" && doc.vatOverride ? doc.vatOverride : null;
  const fr = seller.vatRegime !== "assujetti" || !!override;
  const isQuote = doc.docType === "quote";
  const isCredit = doc.docType === "credit";
  const tv = useMemo(() => totals(doc.lines, fr ? "franchise" : "assujetti"), [doc.lines, fr]);
  const client = customers.find((c) => c.id === doc.customerId);
  // Facture légale : mentions du vendeur et du client complètes, sinon impossible d'enregistrer ou d'émettre.
  const clientGaps = client && !isQuote ? clientMissing(client) : [];
  const blocked = !isQuote && (missing.length > 0 || clientGaps.length > 0);
  const set = (patch: Partial<EditorDoc>) => setDoc((d) => ({ ...d, ...patch }));
  const setLine = (i: number, patch: Partial<SalesLine>) => setDoc((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const title = isQuote ? (doc.number ? `Devis ${doc.number}` : t("Nouveau devis")) : isCredit ? t("Note de crédit") : doc.id ? t("Brouillon de facture") : t("Nouvelle facture");
  const back = doc.id ? `/app/factures/${doc.id}` : isQuote ? "/app/factures/devis" : "/app/factures/liste";

  const payload = () => ({ id: doc.id, docType: doc.docType, customerId: doc.customerId, issueDate: doc.issueDate, serviceDate: doc.serviceDate, dueDate: doc.dueDate, validUntil: doc.validUntil, notes: doc.notes, lines: doc.lines, relatedId: doc.relatedId ?? null, appointmentId: doc.appointmentId ?? null, vatOverride: (override as "autoliquidation" | "intracom" | "intracom_biens" | "hors_ue" | null) ?? null });

  function save(then?: "issue") {
    setError(null);
    start(async () => {
      const r = await saveDocument(payload());
      if (!r.ok) return setError(r.error, r.fix);
      if (then === "issue" && r.id) {
        const i = await issueDocument(r.id);
        if (!i.ok) {
          setConfirming(false);
          set({ id: r.id });
          return setError(i.error, i.fix);
        }
      }
      router.push(`/app/factures/${r.id}`);
      router.refresh();
    });
  }

  return (
    <>
      <Link href={back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden="true" />{t("Retour")}</Link>
      <PageHeader
        title={title}
        description={isQuote ? t("Le devis reste modifiable tant qu'il n'est pas facturé.") : isCredit ? `Annule ou corrige la facture ${doc.related?.number ?? ""}. Ajustez les lignes si l'annulation est partielle.` : t("Le numéro définitif est attribué au moment de l'émission.")}
        action={
          isQuote ? (
            <Button loading={pending} onClick={() => save()}>{t("Enregistrer le devis")}</Button>
          ) : (
            <>
              {doc.id ? <a href={`/app/factures/${doc.id}/pdf`} download className="inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><Download className="size-4" aria-hidden="true" />PDF</a> : null}
              <Button variant="secondary" disabled={pending || blocked} onClick={() => save()}>{t("Enregistrer le brouillon")}</Button>
              <Button icon={<Send className="size-4" aria-hidden="true" />} disabled={pending || blocked} onClick={() => { setError(null); setConfirming(true); }}>Émettre {isCredit ? t("la note de crédit") : "la facture"}</Button>
            </>
          )
        }
      />
      {missing.length && !isQuote ? (
        <p className="mb-4 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
          Pour créer une facture, ajoutez d&apos;abord {missing.join(", ")} dans les <Link href="/app/factures/reglages" className="font-medium underline">{t("réglages de facturation")}</Link>{t(". Ces mentions sont obligatoires sur une facture.")}
        </p>
      ) : null}
      {error ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          <p className="min-w-0 flex-1">{error}</p>
          {/* Nouvel onglet : la facture en cours de saisie n'est pas encore enregistrée, on ne la fait pas perdre. */}
          {fix ? <a href={fix.href} target="_blank" rel="noopener" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{fix.label}<ExternalLink className="size-4" aria-hidden="true" /></a> : null}
        </div>
      ) : null}
      {fix ? <p className="-mt-2 mb-4 text-sm text-muted">Les réglages s&apos;ouvrent dans un nouvel onglet : enregistrez-les, puis revenez ici et cliquez à nouveau. Rien de ce que vous avez saisi n&apos;est perdu.</p> : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {assist && !isCredit ? (
            <DocDescribe
              quote={isQuote}
              voice={assist.voice}
              onDraft={(d) => setDoc((o) => ({
                ...o,
                // Les lignes vides laissent la place ; celles déjà remplies sont gardées, les nouvelles s'ajoutent à la suite.
                lines: [...o.lines.filter((l) => l.desc.trim() || num(l.price)), ...d.lines.map((l) => ({ ...newLine(), ...l, ...(l.free ? { free: true } : { free: undefined }) }))],
                customerId: o.customerId ?? (d.customerId && customers.some((c) => c.id === d.customerId) ? d.customerId : null),
                notes: d.notes && !o.notes.includes(d.notes) ? (o.notes ? `${o.notes}\n${d.notes}` : d.notes) : o.notes,
              }))}
            />
          ) : null}
          <Card>
            <CardHeader title={isQuote ? "Destinataire" : "Client"} action={!isCredit ? <Button size="sm" variant="ghost" icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setNewClient((v) => !v)}>Nouveau {clientWord}</Button> : undefined} />
            <div className="space-y-4 p-5">
              <Field label={isQuote ? t("Devis pour") : t("Facturer à")} htmlFor="e-client" hint={!customers.length ? `Aucun ${clientWord} pour l'instant : créez-le avec « Nouveau ${clientWord} ».` : undefined}>
                <Select id="e-client" value={doc.customerId ?? ""} disabled={isCredit} onChange={(e) => set({ customerId: e.target.value || null })}>
                  <option value="">{t("Choisir…")}</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.company ? `${c.company} (${c.name})` : c.name}</option>
                  ))}
                </Select>
              </Field>
              {client && clientGaps.length ? (
                <ClientBillingFix
                  key={client.id}
                  client={client}
                  gaps={clientGaps}
                  onSaved={(patch) => setCustomers((list) => list.map((c) => (c.id === client.id ? { ...c, ...patch } : c)))}
                />
              ) : null}
              {newClient ? (
                <NewClientForm
                  onCreated={(c) => {
                    setCustomers((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)));
                    set({ customerId: c.id });
                    setNewClient(false);
                  }}
                />
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Dates" />
            <div className="space-y-3 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label={isQuote ? t("Date du devis") : t("Date d'émission")} htmlFor="e-issue">
                  <Input id="e-issue" type="date" value={doc.issueDate} onChange={(e) => set({ issueDate: e.target.value })} />
                </Field>
                {isQuote ? (
                  <Field label={t("Valable jusqu'au")} htmlFor="e-valid" className="sm:col-span-2">
                    <Input id="e-valid" type="date" value={doc.validUntil ?? ""} onChange={(e) => set({ validUntil: e.target.value || null })} />
                  </Field>
                ) : isCredit ? null : (
                  <>
                    <Field label={t("Date de prestation")} htmlFor="e-service">
                      <Input id="e-service" type="date" value={doc.serviceDate ?? ""} onChange={(e) => set({ serviceDate: e.target.value || null })} />
                    </Field>
                    <Field label="Échéance" htmlFor="e-due">
                      <Input id="e-due" type="date" value={doc.dueDate ?? ""} onChange={(e) => set({ dueDate: e.target.value || null })} />
                    </Field>
                  </>
                )}
                {seller.vatRegime === "assujetti" ? (
                  <Field label={t("TVA")} htmlFor="e-vat" className="sm:col-span-2" hint={override === "hors_ue" ? t("Facture sans TVA belge, avec la mention légale. Gardez une preuve que le client est hors de l'UE (et, pour des biens, la preuve d'exportation).") : override ? t("Facture sans TVA, avec la mention légale. Le client doit avoir un n° de TVA valide.") : undefined}>
                    <Select id="e-vat" value={doc.vatOverride ?? ""} onChange={(e) => set({ vatOverride: e.target.value || null })}>
                      <option value="">{t("TVA normale (taux par ligne)")}</option>
                      {Object.entries(REVERSE_CHARGE).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
                    </Select>
                  </Field>
                ) : null}
              </div>
              {!isCredit ? (
                <div className="flex flex-wrap gap-2" aria-label={t("Délais rapides")}>
                  {(isQuote ? [[15, "15 jours"], [30, t("30 jours")], [60, "60 jours"]] : [[0, t("À réception")], [15, "15 jours"], [30, t("30 jours")]]).map(([n, l]) => (
                    <button key={l} type="button" onClick={() => (isQuote ? set({ validUntil: addDays(doc.issueDate, Number(n)) }) : set({ dueDate: addDays(doc.issueDate, Number(n)) }))} className="h-8 rounded-full border border-border-strong px-3 text-sm text-muted transition-colors hover:border-muted hover:text-text">
                      {l}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader
              title={t("Prestations")}
              action={
                catalog.length ? (
                  <Select
                    aria-label={t("Ajouter depuis le catalogue")}
                    value=""
                    className="h-9 w-56"
                    onChange={(e) => {
                      const item = catalog.find((c) => `${c.source}:${c.id}` === e.target.value);
                      if (!item) return;
                      const line = { ...newLine(), desc: item.name, unit: item.unit, price: item.price, vat: item.vat };
                      setDoc((d) => ({ ...d, lines: [...d.lines.filter((l) => l.desc.trim() || num(l.price)), line] }));
                    }}
                  >
                    <option value="">{t("Ajouter depuis le catalogue…")}</option>
                    {catalog.some((c) => c.source === "prestation") ? (
                      <optgroup label={t("Vos prestations RDV")}>
                        {catalog.filter((c) => c.source === "prestation").map((c) => <option key={c.id} value={`prestation:${c.id}`}>{c.name} · {money(c.price)}</option>)}
                      </optgroup>
                    ) : null}
                    {catalog.some((c) => c.source === "catalogue") ? (
                      <optgroup label={t("Catalogue")}>
                        {catalog.filter((c) => c.source === "catalogue").map((c) => <option key={c.id} value={`catalogue:${c.id}`}>{c.name} · {money(c.price)}</option>)}
                      </optgroup>
                    ) : null}
                  </Select>
                ) : undefined
              }
            />
            <div className="space-y-4 p-5">
              {doc.lines.map((l, i) => (
                <div key={l.id} className={cn("grid grid-cols-2 gap-3 rounded-lg border border-border p-3 sm:grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)_auto]", !fr && "sm:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_84px_auto]")}>
                  <div className="col-span-full">
                    <label className="mb-1 block text-xs font-medium text-muted" htmlFor={`l-desc-${l.id}`}>Description</label>
                    <Textarea id={`l-desc-${l.id}`} rows={2} className="min-h-10" value={l.desc} placeholder={t("Ex. : Prestation, produit ou main-d'œuvre")} onChange={(e) => setLine(i, { desc: e.target.value })} />
                    <label className="mt-2 inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={Boolean(l.free)} onChange={(e) => setLine(i, { free: e.target.checked })} />
                      <span>{t("Offert")}</span>
                      <span className="text-muted">{t("le prix reste affiché, puis il est déduit du total")}</span>
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted" htmlFor={`l-qty-${l.id}`}>Qté</label>
                    <DecimalInput id={`l-qty-${l.id}`} className="tabular-nums" value={num(l.qty)} onValue={(n) => setLine(i, { qty: Math.max(0, n) })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted" htmlFor={`l-unit-${l.id}`}>Unité</label>
                    <Select id={`l-unit-${l.id}`} value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })}>
                      {[...new Set([l.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted" htmlFor={`l-price-${l.id}`}>Prix unit. €{fr ? "" : " HTVA"}</label>
                    <DecimalInput id={`l-price-${l.id}`} className="tabular-nums" placeholder="0,00" value={num(l.price)} onValue={(n) => setLine(i, { price: n })} />
                  </div>
                  {fr ? null : (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted" htmlFor={`l-vat-${l.id}`}>TVA</label>
                      <Select id={`l-vat-${l.id}`} value={l.vat} onChange={(e) => setLine(i, { vat: Number(e.target.value) })}>
                        {VAT_RATES.map((r) => <option key={r} value={r}>{r} %</option>)}
                      </Select>
                    </div>
                  )}
                  <div className="flex items-end justify-between gap-2 sm:flex-col sm:items-end sm:justify-end">
                    <span className={cn("text-sm font-medium tabular-nums sm:pb-2", l.free && "text-muted line-through")}>{money(num(l.qty) * num(l.price))}</span>
                    <Button variant="ghost" size="sm" aria-label={t("Supprimer la ligne")} disabled={doc.lines.length < 2} onClick={() => setDoc((d) => ({ ...d, lines: d.lines.filter((_, j) => j !== i) }))}><Trash2 className="size-4" aria-hidden="true" /></Button>
                  </div>
                </div>
              ))}
              <Button size="sm" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDoc((d) => ({ ...d, lines: [...d.lines, newLine()] }))}>{t("Ajouter une ligne")}</Button>
              <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
                {tv.offered.length ? (
                  <>
                    <div className="flex justify-between"><span>{t("Sous-total")}</span><span className="tabular-nums">{money(tv.gross)}</span></div>
                    {tv.offered.map((o, k) => <div key={k} className="flex justify-between gap-3 text-muted"><span className="min-w-0 truncate">{o.label} : {t("offert")}</span><span className="shrink-0 tabular-nums">- {money(o.amt)}</span></div>)}
                  </>
                ) : null}
                {fr ? null : (
                  <>
                    <div className="flex justify-between"><span>{t("Total HTVA")}</span><span className="tabular-nums">{money(tv.ht)}</span></div>
                    {tv.vatRows.map((v) => <div key={v.rate} className="flex justify-between text-muted"><span>TVA {v.rate} %</span><span className="tabular-nums">{money(v.amt)}</span></div>)}
                  </>
                )}
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><span>Total{fr ? "" : " TVAC"}</span><span className="tabular-nums">{money(fr ? tv.ht : tv.ttc)}</span></div>
                <p className="text-right text-xs text-muted">
                  {override ? t("Autoliquidation : pas de TVA facturée") : fr ? t("Franchise : pas de TVA facturée") : t("Assujetti à la TVA")} ·{" "}
                  <Link href="/app/factures/reglages?voir=tva#tva" className="font-medium text-accent hover:text-accent-hover">{t("Modifier")}</Link>
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t("Note sur le document")} />
            <div className="p-5">
              <Field label={t("Note")} htmlFor="e-notes" hint={t("Affichée sous les prestations. Les mentions légales sont ajoutées automatiquement.")}>
                <Textarea id="e-notes" rows={3} value={doc.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t("Ex. : Merci pour votre confiance.")} />
              </Field>
            </div>
          </Card>
        </div>

        <div className="min-w-0">
          <div className="xl:sticky xl:top-6">
            <p className="mb-2 text-sm font-medium text-muted">{t("Aperçu")}</p>
            <A4Frame>
              <InvoiceDocument doc={{ ...doc, number: doc.number }} seller={override ? { ...seller, vatRegime: override } : seller} client={clientParty(client)} />
            </A4Frame>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title={`Émettre ${isCredit ? t("la note de crédit") : "la facture"} ?`}
        confirmLabel="Émettre"
        loading={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => save("issue")}
      >
        {t("Montant :")} <b>{money(fr ? tv.ht : tv.ttc)}</b>{client ? <> pour <b>{client.company || client.name}</b></> : null}.
        <br />
        <br />
        {t("Une fois émise, elle reçoit son numéro définitif et ne peut plus être modifiée ni supprimée. Pour corriger une erreur, vous ferez une note de crédit.")}
      </ConfirmDialog>
    </>
  );
}

function NewClientForm({ onCreated }: { onCreated: (c: CustomerOption) => void }) {
  const t = useT();
  const [v, setV] = useState({ name: "", company: "", email: "", phone: "", vatNumber: "", street: "", postalCode: "", city: "", country: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = (k: keyof typeof v, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`nc-${k}`} error={errors[k]}>
      <Input id={`nc-${k}`} value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} aria-invalid={!!errors[k] || undefined} {...extra} />
    </Field>
  );
  return (
    <div className="space-y-4 rounded-lg border border-border bg-surface-muted p-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {f("name", t("Nom et prénom"), { autoComplete: "name" })}
        {f("company", t("Société (facultatif)"))}
        {f("email", t("Email"), { type: "email" })}
        {f("phone", t("Téléphone"), { type: "tel" })}
        {f("vatNumber", t("TVA / N° d'entreprise"))}
        {f("street", t("Rue et numéro"))}
        {f("postalCode", t("Code postal"))}
        {f("city", t("Ville"))}
      </div>
      {msg ? <p className="text-sm text-danger" role="alert">{msg}</p> : null}
      <Button
        size="sm"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await saveBillingClient(null, v);
            if (!r.ok) {
              setErrors(r.fieldErrors ?? {});
              setMsg(r.error);
              return;
            }
            onCreated({ id: r.id!, name: v.name, company: v.company || null, email: v.email || null, phone: v.phone || null, vatNumber: v.vatNumber || null, street: v.street || null, postalCode: v.postalCode || null, city: v.city || null, country: v.country || null });
          })
        }
      >
        {t("Ajouter")}
      </Button>
    </div>
  );
}

/** Fiche client incomplète : les mentions obligatoires se complètent ici même, sans quitter la facture. */
function ClientBillingFix({ client, gaps, onSaved }: { client: CustomerOption; gaps: string[]; onSaved: (patch: Partial<CustomerOption>) => void }) {
  const t = useT();
  const [v, setV] = useState({ company: client.company ?? "", vatNumber: client.vatNumber ?? "", street: client.street ?? "", postalCode: client.postalCode ?? "", city: client.city ?? "", country: client.country ?? "Belgique" });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = clientMissing({ name: client.name, ...v });
  const f = (k: keyof typeof v, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`cf-${k}`}><Input id={`cf-${k}`} value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} {...extra} /></Field>
  );
  return (
    <div className="rounded-xl border border-warning/40 bg-warning-soft/50 p-4">
      <p className="text-sm font-medium text-warning">{t("Informations obligatoires manquantes")}</p>
      <p className="mt-0.5 text-sm text-muted">Une facture doit indiquer {gaps.join(", ")}. Complétez-les ici : elles sont enregistrées sur la fiche.</p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {f("street", t("Rue et numéro"), { autoComplete: "street-address", required: true })}
        <div className="grid min-w-0 grid-cols-[110px_minmax(0,1fr)] gap-3">
          {f("postalCode", t("Code postal"), { autoComplete: "postal-code", inputMode: "numeric", required: true })}
          {f("city", t("Ville"), { autoComplete: "address-level2", required: true })}
        </div>
        {f("company", t("Société (si c'est une entreprise)"), { autoComplete: "organization" })}
        {f("vatNumber", v.company.trim() ? t("N° de TVA ou d'entreprise") : t("N° de TVA (si entreprise)"), { placeholder: "BE0123456789" })}
      </div>
      {err ? <p className="mt-2 text-sm text-danger" role="alert">{err}</p> : null}
      <Button
        size="sm"
        className="mt-3"
        loading={pending}
        disabled={live.length > 0}
        onClick={() => start(async () => {
          setErr(null);
          const r = await saveCustomerBilling(client.id, v);
          if (!r.ok) return setErr(r.error);
          onSaved({ company: v.company || null, vatNumber: v.vatNumber || null, street: v.street, postalCode: v.postalCode, city: v.city, country: v.country || null });
        })}
      >
        {t("Enregistrer sur la fiche")}
      </Button>
      {live.length ? <p className="mt-2 text-xs text-muted">Encore à remplir : {live.join(", ")}.</p> : null}
    </div>
  );
}
