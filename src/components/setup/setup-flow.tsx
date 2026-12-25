"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowLeft, Check, Loader2, Settings2 } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { MonthPicker } from "@/components/ui/month-picker";
import { cn } from "@/lib/cn";
import type { Answers } from "@/lib/compta-guide";
import { bceFmt, bceValid, ibanFmt } from "@/lib/invoicing";
import { SETUP_STEPS, setupErrors, type SetupInput, type SetupStep } from "@/lib/setup";
import { lookupCompany } from "@/server/actions/invoicing";
import { completeSetup } from "@/server/actions/setup";

const TITLES: Record<SetupStep, string> = { company: "Entreprise", activity: "Activité", vat: "TVA", bank: "Banque" };
const HEADS: Record<SetupStep, [string, string]> = {
  company: ["Votre entreprise", "Ces informations sont obligatoires sur une facture belge."],
  activity: ["Votre activité", "Pour savoir ce que vous devez déclarer, et quand."],
  vat: ["Votre TVA", "Regardez une de vos factures, ou l'attestation reçue à votre inscription."],
  bank: ["Votre compte", "Le compte sur lequel vos clients vous paient. Il figure sur vos factures."],
};

/** « Configurez votre activité » : un message, quatre étapes, puis plus jamais. */
export function SetupFlow({ initial, canManage, children }: { initial: SetupInput; canManage: boolean; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [skip, setSkip] = useState(false);
  if (skip) return <>{children}</>;
  if (open) return <Steps initial={initial} onClose={() => setOpen(false)} />;
  return (
    <Card>
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden="true"><Settings2 className="size-6" /></span>
        <h1 className="mt-4 text-xl font-semibold">{t("Configurez votre activité pour commencer")}</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">{canManage ? t("Quatre étapes et trois minutes suffisent. Vous pourrez ensuite facturer et encoder vos dépenses.") : t("Le responsable de l'entreprise doit d'abord compléter ces informations.")}</p>
        {canManage ? <Button className="mt-6 h-11 px-6" onClick={() => setOpen(true)}>{t("Commencer")}</Button> : null}
        {children ? <button type="button" onClick={() => setSkip(true)} className="mt-3 min-h-10 text-sm text-muted underline-offset-4 hover:text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent">{t("Voir mes pièces existantes")}</button> : null}
      </div>
    </Card>
  );
}

function Steps({ initial, onClose }: { initial: SetupInput; onClose: () => void }) {
  const t = useT();
  const [step, setStep] = useState(0);
  const [v, setV] = useState<SetupInput>(() => ({ ...initial, bce: initial.bce ? bceFmt(initial.bce) : "", iban: initial.iban ? ibanFmt(initial.iban) : "", answers: { ...initial.answers, vatNumber: "oui", form: initial.answers.form ?? (initial.legalForm === "Personne physique" ? "personne_physique" : "societe") } }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<"idle" | "loading" | "found" | "manual">("idle");
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const id = SETUP_STEPS[step]!;
  const last = step === SETUP_STEPS.length - 1;
  const company = v.answers.form === "societe";

  const set = (patch: Partial<SetupInput>) => { setV((o) => ({ ...o, ...patch })); setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch)))); };
  const answer = (patch: Answers) => { setV((o) => ({ ...o, answers: { ...o.answers, ...patch } })); setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch)))); };

  // Numéro complet : le nom et l'adresse officiels arrivent automatiquement.
  const digits = v.bce.replace(/\D/g, "");
  const seen = useRef(initial.bce.replace(/\D/g, ""));
  useEffect(() => {
    if (digits.length !== 10 || !bceValid(digits) || seen.current === digits) return;
    let alive = true;
    const timer = setTimeout(() => {
      seen.current = digits;
      setFound("loading");
      void lookupCompany(digits).catch(() => ({ state: "unavailable" as const })).then((r) => {
        if (!alive) return;
        if (r.state !== "found") return setFound("manual");
        setFound("found");
        setV((o) => ({ ...o, legalName: r.company.name || o.legalName, street: r.company.street || o.street, zip: r.company.zip || o.zip, city: r.company.city || o.city }));
        setErrors({});
      });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [digits]);

  useEffect(() => { title.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [step]);

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errs = setupErrors(v, id);
    setErrors(errs);
    if (Object.keys(errs).length) { document.getElementById(`su-${Object.keys(errs)[0]}`)?.focus(); return; }
    if (!last) { setStep(step + 1); return; }
    start(async () => {
      const legalForm = !company ? "Personne physique" : v.legalForm === "Personne physique" ? "SRL" : v.legalForm;
      const r = await completeSetup({ ...v, legalForm }).catch(() => ({ ok: false as const, error: "Connexion perdue : réessayez." }));
      // Rechargement complet : la page demandée au départ s'ouvre, sans ce parcours.
      if (r.ok) return window.location.reload();
      if ("step" in r && r.step) setStep(SETUP_STEPS.indexOf(r.step));
      if ("fields" in r && r.fields) setErrors(r.fields);
      setError(r.error);
    });
  };

  const pick = (key: keyof Answers, label: string, options: [string, string, string?][], columns = "sm:grid-cols-3") => (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{t(label)}</legend>
      <div className={cn("grid gap-2", columns)}>
        {options.map(([value, text, hint], i) => (
          <label key={value} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent", v.answers[key] === value ? "border-accent bg-accent-soft" : errors[key] ? "border-danger" : "border-border-strong hover:bg-surface-muted")}>
            <input id={i ? undefined : `su-${key}`} type="radio" name={key} value={value} checked={v.answers[key] === value} onChange={() => answer({ [key]: value, ...(key === "invoiceVat" ? { periodicity: undefined, turnover: undefined } : {}) })} className="size-4 shrink-0 accent-[var(--accent)]" />
            <span><span className="block font-medium">{t(text)}</span>{hint ? <span className="block text-muted">{t(hint)}</span> : null}</span>
          </label>
        ))}
      </div>
      {errors[key] ? <p className="mt-1.5 text-sm text-danger" role="alert">{t(errors[key]!)}</p> : null}
    </fieldset>
  );
  const input = (key: "legalName" | "street" | "zip" | "city" | "bce" | "iban", label: string, props: React.ComponentProps<typeof Input> & { hint?: string } = {}) => {
    const { hint, ...rest } = props;
    return <Field label={label} htmlFor={`su-${key}`} error={errors[key]} hint={hint}><Input id={`su-${key}`} className="h-11 text-base sm:text-sm" value={v[key]} onChange={(e) => set({ [key]: e.target.value })} aria-invalid={!!errors[key] || undefined} {...rest} /></Field>;
  };

  return (
    <div>
      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label={t("Étapes")}>
        {SETUP_STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            <span className={cn("block h-1.5 rounded-full transition-colors", i <= step ? "bg-accent" : "bg-border")} aria-hidden="true" />
            <span className={cn("mt-2 flex items-center gap-1 text-sm", i === step ? "font-medium text-text" : "text-muted")}>{i < step ? <Check className="hidden size-4 shrink-0 sm:block" aria-hidden="true" /> : null}{t(TITLES[s])}</span>
          </li>
        ))}
      </ol>
      <Card>
        <form onSubmit={next} noValidate className="p-5 sm:p-6">
          <h1 ref={title} tabIndex={-1} className="text-xl font-semibold outline-none">{t(HEADS[id][0])}</h1>
          <p className="mt-1 text-sm text-muted">{t(HEADS[id][1])}</p>
          <div className="mt-6 space-y-5">
            {id === "company" ? (
              <>
                {pick("form", "Vous travaillez", [["personne_physique", "En mon nom"], ["societe", "Via une société"]], "grid-cols-2")}
                <div>
                  {input("bce", "Numéro d'entreprise", { placeholder: "1234.567.890", inputMode: "numeric", autoComplete: "off", hint: "Il est identique à votre numéro de TVA, sans « BE »." })}
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted" aria-live="polite">
                    {found === "loading" ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Recherche de votre entreprise…")}</> : found === "found" ? <span className="inline-flex items-center gap-1.5 text-success"><Check className="size-4" aria-hidden="true" />{t("Entreprise trouvée : vérifiez les informations ci-dessous.")}</span> : found === "manual" ? t("Entreprise introuvable : veuillez compléter les informations ci-dessous.") : null}
                  </p>
                </div>
                {company ? (
                  <Field label="Forme juridique" htmlFor="su-legalForm"><Select id="su-legalForm" className="h-11" value={v.legalForm === "Personne physique" ? "SRL" : v.legalForm} onChange={(e) => set({ legalForm: e.target.value })}>{["SRL", "SA", "SC", "ASBL", "SNC", "SComm"].map((f) => <option key={f}>{f}</option>)}</Select></Field>
                ) : null}
                {input("legalName", company ? "Nom de la société" : "Prénom et nom", { autoComplete: company ? "organization" : "name" })}
                {input("street", "Rue et numéro", { autoComplete: "street-address" })}
                <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">{input("zip", "Code postal", { autoComplete: "postal-code", inputMode: "numeric" })}{input("city", "Ville", { autoComplete: "address-level2" })}</div>
              </>
            ) : null}
            {id === "activity" ? (
              <>
                {pick("activity", "Vous êtes indépendant", [["principale", "À titre principal"], ["complementaire", "En complément"], ["etudiant", "Étudiant"]])}
                {pick("clients", "Vos clients", [["particuliers", "Particuliers"], ["entreprises", "Entreprises"], ["les_deux", "Les deux"]])}
                {pick("foreign", "Achetez-vous à l'étranger ? (Google, Meta, logiciels…)", [["oui", "Oui"], ["non", "Non"], ["ne_sais_pas", "Je ne sais pas"]])}
                <Field label="Indépendant depuis (facultatif)" htmlFor="su-vatSince"><MonthPicker id="su-vatSince" className="max-w-80" value={v.answers.vatSince ?? ""} onChange={(x) => answer({ vatSince: x || undefined })} /></Field>
              </>
            ) : null}
            {id === "vat" ? (
              <>
                {pick("invoiceVat", "Sur vos factures", [["oui", "J'ajoute la TVA", "6, 12 ou 21 %"], ["franchise", "Franchise des petites entreprises", "Pas de TVA, moins de 25 000 € par an"], ["article44", "Exempté, article 44", "Kiné, médecin, psychologue, enseignement…"], ["mixte", "Les deux", "Une partie avec TVA, une partie exemptée"]], "")}
                {v.answers.invoiceVat === "oui" || v.answers.invoiceVat === "mixte" ? pick("periodicity", "Vous la déclarez", [["trimestrielle", "Tous les 3 mois"], ["mensuelle", "Tous les mois"], ["ne_sais_pas", "Je ne sais pas"]]) : null}
                {v.answers.invoiceVat === "franchise" ? pick("turnover", "Vos ventes sur un an", [["moins_25k", "Moins de 25 000 €"], ["plus_25k", "Plus de 25 000 €"]], "sm:grid-cols-2") : null}
                {!v.answers.invoiceVat || v.answers.invoiceVat === "ne_sais_pas" ? <p className="text-sm text-muted">{t("Vous ne savez pas ? Votre guichet d'entreprises (Partena, Xerius, Liantis…) pourra vous renseigner par téléphone.")}</p> : null}
              </>
            ) : null}
            {id === "bank" ? (
              <>
                {input("iban", "IBAN", { placeholder: "BE00 0000 0000 0000", autoComplete: "off" })}
                <Field label="Vos clients paient sous" htmlFor="su-days"><Select id="su-days" className="h-11" value={String(v.paymentDays)} onChange={(e) => set({ paymentDays: Number(e.target.value) })}>{[0, 8, 15, 30, 45, 60].map((n) => <option key={n} value={n}>{n ? `${n} ${t("jours")}` : t("À réception")}</option>)}</Select></Field>
              </>
            ) : null}
          </div>
          {error ? <p className="mt-5 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
          <div className="mt-8 flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" className="h-11" disabled={pending} icon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => { setErrors({}); setError(null); if (step) setStep(step - 1); else onClose(); }}>{t("Retour")}</Button>
            <Button type="submit" className="h-11 px-6" loading={pending}>{t(last ? "Terminer" : "Continuer")}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
