"use client";

import { useEffect, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { UnsavedBar } from "@/components/ui/unsaved-bar";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { bceFmt, ibanFmt, type SellerSettings } from "@/lib/invoicing";
import { lookupCompany, saveInvoiceSettings } from "@/server/actions/invoicing";
import type { CompanyFound } from "@/lib/bce-lookup";
import { Building2, Check } from "lucide-react";
import { useT } from "@/components/app-locale";

const COLORS = ["#4f46e5", "#0f766e", "#1d4ed8", "#9d174d", "#b45309", "#18181b"];

/** Identité de facturation : les mentions obligatoires d'une facture belge, l'IBAN et le régime TVA. */
export function InvoiceSettingsForm({ initial, saved, canManage }: { initial: SellerSettings; saved: boolean; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const start0 = () => ({ ...initial, bce: initial.bce ? bceFmt(initial.bce) : "", iban: initial.iban ? ibanFmt(initial.iban) : "" });
  const [v, setV] = useState(start0);
  const [base, setBase] = useState(start0);
  const dirty = canManage && JSON.stringify(v) !== JSON.stringify(base);
  // Lien « Modifier » depuis une facture : on fait défiler jusqu'au régime TVA et on l'entoure un instant.
  const voir = useSearchParams().get("voir");
  const [flash, setFlash] = useState(voir === "tva");
  useEffect(() => {
    if (voir !== "tva") return;
    document.getElementById("tva")?.scrollIntoView({ behavior: "smooth", block: "center" });
    const tv = setTimeout(() => setFlash(false), 3500);
    return () => clearTimeout(tv);
  }, [voir]);
  // Premier passage : aucun régime coché d'office, c'est au professionnel de le choisir.
  const [regimeChosen, setRegimeChosen] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((o) => ({ ...o, [k]: val }));
  const text = (k: keyof typeof v, label: string, extra: React.ComponentProps<typeof Input> & { hint?: string } = {}) => {
    const { hint, ...rest } = extra;
    return (
      <Field label={label} htmlFor={`s-${k}`} error={errors[k]} hint={hint}>
        <Input id={`s-${k}`} value={String(v[k] ?? "")} disabled={!canManage} onChange={(e) => set(k, e.target.value as never)} aria-invalid={!!errors[k] || undefined} {...rest} />
      </Field>
    );
  };
  // Numéro d'entreprise complet → on va lire le nom et l'adresse officiels, pour éviter toute faute de frappe.
  const [co, setCo] = useState<{ n: string; state: "loading" | "invalid" | "unknown" | "unavailable" } | { n: string; state: "found"; company: CompanyFound } | null>(null);
  const bceDigits = String(v.bce ?? "").replace(/\D/g, "");
  useEffect(() => {
    if (!canManage || bceDigits.length < 9 || bceDigits.length > 10) return;
    const n = bceDigits.padStart(10, "0");
    const timer = setTimeout(() => {
      setCo({ n, state: "loading" });
      lookupCompany(n).then((r) => setCo((cur) => (cur?.n === n ? { n, ...r } : cur))).catch(() => setCo((cur) => (cur?.n === n ? { n, state: "unavailable" } : cur)));
    }, 500);
    return () => clearTimeout(timer);
  }, [bceDigits, canManage]);
  const coNow = co && co.n === bceDigits.padStart(10, "0") && bceDigits.length >= 9 ? co : null;
  const applied = coNow?.state === "found" && v.legalName === coNow.company.name && v.street === coNow.company.street && v.zip === coNow.company.zip && v.city === coNow.company.city;
  const applyCompany = (c: CompanyFound) => setV((o) => ({ ...o, legalName: c.name, street: c.street || o.street, zip: c.zip || o.zip, city: c.city || o.city }));
  const submit = () => {
    if (!regimeChosen) {
      setErrors({ vatRegime: "Choisissez votre régime de TVA." });
      setMsg({ ok: false, text: "Choisissez votre régime de TVA avant d'enregistrer." });
      document.getElementById("tva")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    start(async () => {
      const r = await saveInvoiceSettings({ ...v, paymentDays: Number(v.paymentDays) });
      setErrors(r.ok ? {} : (r.fieldErrors ?? {}));
      setMsg(r.ok ? { ok: true, text: r.message ?? t("Enregistré.") } : { ok: false, text: r.error });
      if (r.ok) { setBase(v); router.refresh(); }
    });
  };

  return (
    <div className="space-y-6">
      {!saved ? <p className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent-soft-foreground" role="status">{t("Complétez ces informations une fois : elles apparaissent sur toutes vos factures. Les informations déjà connues de votre établissement sont préremplies.")}</p> : null}
      <Card>
        <CardHeader title={t("Votre entreprise")} description={t("Mentions obligatoires : nom, adresse et numéro d'entreprise (BCE).")} />
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {text("bce", t("Numéro d'entreprise (BCE)"), { placeholder: "1234.567.890", inputMode: "numeric", hint: t("Saisissez votre numéro : nous retrouvons votre nom et votre adresse officiels.") })}
            <div aria-live="polite">
              {coNow?.state === "loading" ? <p className="mt-2 text-sm text-muted">{t("Recherche de votre entreprise…")}</p> : null}
              {coNow?.state === "found" ? (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
                  <Building2 className="size-5 shrink-0 text-accent" aria-hidden="true" />
                  <p className="min-w-0 flex-1"><b className="font-semibold">{coNow.company.name}</b><span className="block text-muted">{[coNow.company.street, [coNow.company.zip, coNow.company.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</span></p>
                  {applied ? <span className="inline-flex items-center gap-1.5 font-medium text-success"><Check className="size-4" aria-hidden="true" />{t("Informations reprises")}</span> : <Button type="button" size="sm" onClick={() => applyCompany(coNow.company)}>{t("Utiliser ces informations")}</Button>}
                </div>
              ) : null}
              {coNow?.state === "invalid" ? <p className="mt-2 text-sm text-danger" role="alert">{t("Ce numéro n'existe pas : vérifiez les chiffres (10 chiffres, ex. 0123.456.789).")}</p> : null}
              {coNow?.state === "unknown" ? <p className="mt-2 text-sm text-muted">{t("Numéro correct, mais pas inscrit à la TVA : remplissez votre nom et votre adresse ci-dessous.")}</p> : null}
              {coNow?.state === "unavailable" ? <p className="mt-2 text-sm text-muted">{t("Le registre ne répond pas pour l'instant : remplissez votre nom et votre adresse ci-dessous.")}</p> : null}
            </div>
          </div>
          {text("legalName", t("Nom ou raison sociale"), { hint: t("Votre nom si vous êtes en personne physique."), autoComplete: "organization" })}
          {text("tradeName", t("Nom commercial (facultatif)"))}
          <Field label={t("Forme juridique")} htmlFor="s-legalForm">
            <Select id="s-legalForm" value={v.legalForm} disabled={!canManage} onChange={(e) => set("legalForm", e.target.value)}>
              {[t("Personne physique"), "SRL", "SA", "SC", "ASBL", "SNC", "SComm"].map((f) => <option key={f}>{f}</option>)}
            </Select>
          </Field>
          {text("street", t("Rue et numéro"), { autoComplete: "street-address" })}
          <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
            {text("zip", t("Code postal"), { autoComplete: "postal-code" })}
            {text("city", t("Ville"), { autoComplete: "address-level2" })}
          </div>
          {text("email", t("Email"), { type: "email" })}
          {text("phone", t("Téléphone"), { type: "tel" })}
        </div>
      </Card>

      <Card id="tva" className={cn("scroll-mt-24 transition-shadow duration-500", flash && "ring-4 ring-accent ring-offset-2 ring-offset-background")}>
        <CardHeader title="TVA" description={t("En franchise (chiffre d'affaires sous 25 000 €/an), vos factures ne mentionnent pas de TVA.")} />
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label={t("Régime TVA")}>
            {([["franchise", t("Franchise des petites entreprises"), t("Pas de TVA sur vos factures, mention légale ajoutée.")], ["assujetti", t("Assujetti à la TVA"), t("TVA par ligne (21, 12, 6 ou 0 %), totaux HTVA et TVAC.")], ["exempt", t("Exonéré (soins de santé, art. 44)"), t("Kinés, médecins, paramédicaux : pas de TVA sur les soins, mention d'exonération ajoutée.")]] as const).map(([k, tv, d]) => (
              <button key={k} type="button" role="radio" aria-checked={regimeChosen && v.vatRegime === k} disabled={!canManage} onClick={() => { setRegimeChosen(true); setErrors((o) => ({ ...o, vatRegime: "" })); set("vatRegime", k); }} className={cn("rounded-xl border p-4 text-left transition-colors", regimeChosen && v.vatRegime === k ? "border-accent bg-accent-soft ring-1 ring-accent" : "border-border hover:border-border-strong")}>
                <span className="block text-sm font-semibold">{tv}</span>
                <span className="mt-0.5 block text-sm text-muted">{d}</span>
              </button>
            ))}
          </div>
          {errors.vatRegime ? <p className="text-sm text-danger" role="alert">{errors.vatRegime}</p> : !regimeChosen ? <p className="text-sm text-muted">Pas sûr ? Votre régime figure sur l&apos;attestation reçue à votre inscription à la TVA, ou demandez-le à votre guichet d&apos;entreprises.</p> : null}
          {regimeChosen && v.vatRegime === "assujetti" ? <div className="max-w-sm">{text("vatNumber", t("Numéro de TVA"), { placeholder: "BE 1234.567.890" })}</div> : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="Paiement" description={t("L'IBAN et le QR de paiement apparaissent sur chaque facture.")} />
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
          <div className="sm:col-span-2">{text("iban", "IBAN", { placeholder: "BE00 0000 0000 0000" })}</div>
          {text("bic", t("BIC (facultatif)"))}
          <Field label={t("Délai de paiement")} htmlFor="s-paymentDays">
            <Select id="s-paymentDays" value={String(v.paymentDays)} disabled={!canManage} onChange={(e) => set("paymentDays", Number(e.target.value))}>
              {[0, 8, 15, 30, 45, 60].map((n) => <option key={n} value={n}>{n === 0 ? t("À réception") : `${n} jours`}</option>)}
            </Select>
          </Field>
          {text("prefix", t("Préfixe des numéros (facultatif)"), { placeholder: "Ex. SKY", hint: t("SKY-2026-001. Ne changez plus en cours d'année.") })}
        </div>
      </Card>

      <Card>
        <CardHeader title={t("Apparence et textes")} />
        <div className="space-y-4 p-5">
          <div>
            <p className="mb-2 text-sm font-medium">{t("Couleur des documents")}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Couleur">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={v.color === c} aria-label={c} disabled={!canManage} onClick={() => set("color", c)} className={cn("size-9 rounded-full border-2 transition-transform hover:scale-105", v.color === c ? "border-text" : "border-transparent")} style={{ background: c }} />
              ))}
            </div>
          </div>
          <Field label={t("Note par défaut")} htmlFor="s-defaultNotes" hint={t("Pré-remplie sur chaque nouveau document.")}>
            <Textarea id="s-defaultNotes" rows={2} value={v.defaultNotes} disabled={!canManage} onChange={(e) => set("defaultNotes", e.target.value)} />
          </Field>
          <Field label={t("Pied de page (facultatif)")} htmlFor="s-footerNote" hint={t("Ex. : conditions générales, pénalités de retard.")}>
            <Textarea id="s-footerNote" rows={2} value={v.footerNote} disabled={!canManage} onChange={(e) => set("footerNote", e.target.value)} />
          </Field>
        </div>
      </Card>

      {msg ? <p className={msg.ok ? "text-sm text-success" : "text-sm text-danger"} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      {canManage ? <Button loading={pending} onClick={submit}>{t("Enregistrer")}</Button> : null}
      <UnsavedBar dirty={dirty} pending={pending} onSave={submit} onReset={() => { setV(base); setErrors({}); }} />
    </div>
  );
}
