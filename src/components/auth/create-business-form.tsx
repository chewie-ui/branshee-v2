"use client";

import { useActionState, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { createBusinessAction, type CreateBusinessState } from "@/server/actions/business";
import { submitKeepingValues } from "@/lib/form";
import { cn } from "@/lib/cn";
import { Select } from "@/components/ui/field";
import { useAppLocale } from "@/components/app-locale";
import { COUNTRY_CODES } from "@/lib/countries";
import { useT } from "@/components/app-locale";
import { ProfessionPicker } from "@/components/ui/profession-picker";

const STEPS = ["Votre établissement", "Votre métier", "Où exercez-vous ?"];
/** Skydev : pour toutes les entreprises, pas seulement les indépendants sur rendez-vous. */
const COMPANY_STEPS = ["Votre entreprise", "Votre activité", "Où êtes-vous situé ?"];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Création de l'établissement en trois étapes courtes : nom, métier (liste officielle ou demande d'ajout), ville. */
export function CreateBusinessForm({ professions, company = false, countries = [], initial }: { professions: string[]; company?: boolean; countries?: { code: string; name: string }[]; initial?: { name: string; businessType: string } }) {
  const t = useT();
  const steps = (company ? COMPANY_STEPS : STEPS).map((x) => t(x));
  const locale = useAppLocale();
  // Pays proposé : celui du navigateur s'il est dans la liste, sinon la Belgique.
  const [country, setCountry] = useState("BE");
  useEffect(() => {
    // Le fuseau horaire d'abord (un téléphone belge réglé en « français (France) » est bien en Belgique), puis la langue.
    const TZ: Record<string, string> = { "Europe/Brussels": "BE", "Europe/Paris": "FR", "Europe/Luxembourg": "LU", "Europe/Amsterdam": "NL", "Europe/Zurich": "CH", "Europe/Berlin": "DE", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Lisbon": "PT", "Europe/London": "GB", "Europe/Dublin": "IE" };
    let tz = "";
    try { tz = TZ[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? ""; } catch { /* navigateur ancien */ }
    const r = (navigator.language.split("-")[1] ?? "").toUpperCase();
    const known = (c: string) => (COUNTRY_CODES as readonly string[]).includes(c);
    setCountry(known(tz) ? tz : known(r) ? r : locale === "en" ? "GB" : "BE"); // eslint-disable-line react-hooks/set-state-in-effect -- valeur du navigateur, connue seulement après l'affichage
  }, [locale]);
  const [state, action, pending] = useActionState<CreateBusinessState, FormData>(createBusinessAction, undefined);
  const err = state?.fieldErrors ?? {};
  const [step, setStep] = useState(err.name ? 0 : err.businessType ? 1 : state ? 2 : 0);
  const [name, setName] = useState(state?.values?.name ?? initial?.name ?? "");
  const [type, setType] = useState(state?.values?.businessType ?? initial?.businessType ?? "");
  const [stepError, setStepError] = useState<string | null>(null);
  const known = professions.some((p) => norm(p) === norm(type));
  // Une erreur renvoyée par le serveur doit se voir : on revient à l'étape du champ concerné (sinon elle reste cachée et on croit que « rien ne se passe »).
  useEffect(() => {
    if (!state) return;
    const e = state.fieldErrors ?? {};
    setStep(e.name ? 0 : e.businessType ? 1 : 2); // eslint-disable-line react-hooks/set-state-in-effect -- suit la réponse du serveur
  }, [state]);

  const next = () => {
    if (step === 0 && name.trim().length < 2) return setStepError(company ? t("Indiquez le nom de votre entreprise.") : t("Indiquez le nom de votre établissement."));
    if (step === 1 && !known) return setStepError(company ? t("Choisissez votre activité dans la liste.") : t("Choisissez votre métier dans la liste."));
    setStepError(null);
    setStep((s) => Math.min(2, s + 1));
  };

  return (
    <form onSubmit={submitKeepingValues(action)} className="space-y-5" noValidate>
      <ol className="flex items-center gap-2" aria-label={t("Étapes")}>
        {steps.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-2", i < steps.length - 1 && "flex-1")} aria-current={i === step ? "step" : undefined}>
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", i < step ? "bg-success text-white" : i === step ? "bg-accent text-accent-foreground" : "bg-surface-muted text-muted")}>
              {i < step ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
            </span>
            {i < steps.length - 1 ? <span className={cn("h-px flex-1", i < step ? "bg-success" : "bg-border")} aria-hidden="true" /> : null}
          </li>
        ))}
      </ol>
      <p className="text-sm font-semibold">{steps[step]}</p>
      {state?.error ? <p className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-sm text-warning" role="alert">{state.error}</p> : null}

      <div hidden={step !== 0}>
        <Field label={company ? t("Nom de l'entreprise") : t("Nom de l'établissement")} htmlFor="name" error={err.name ?? (step === 0 ? stepError ?? undefined : undefined)} hint={company ? t("Votre société, commerce, cabinet ou association, tel que vos clients le connaissent.") : t("Tel que vos clients le connaissent.")}>
          <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), next())} maxLength={80} aria-invalid={!!err.name || undefined} />
        </Field>
      </div>

      <div hidden={step !== 1} className="space-y-2">
        <Field label={company ? t("Activité") : t("Métier")} htmlFor="businessType" error={err.businessType ?? (step === 1 ? stepError ?? undefined : undefined)} hint={company ? t("Saisissez les premières lettres, puis sélectionnez votre activité dans la liste. Vous ne trouvez pas votre activité ? Choisissez « Indépendant (autre) » ou « PME (autre) ».") : t("Saisissez les premières lettres, puis sélectionnez votre métier dans la liste. Vous ne trouvez pas votre métier ? Choisissez « Autre ».")}>
          <ProfessionPicker id="businessType" name="businessType" options={professions} value={type} onChange={(v) => { setType(v); setStepError(null); }} onEnter={next} invalid={!!err.businessType} placeholder={company ? t("Kiné, coiffeur, plombier, restaurant, agence web…") : t("Kinésithérapeute, coiffeur, ostéopathe…")} />
        </Field>
      </div>

      <div hidden={step !== 2} className="space-y-4">
        <Field label={t("Ville")} htmlFor="city" error={err.city}>
          <Input id="city" name="city" autoComplete="address-level2" defaultValue={state?.values?.city} maxLength={80} />
        </Field>
        {company ? (
          <Field label={t("Pays")} htmlFor="country" hint={t("Les applications proposées dépendent du pays (factures, paie et comptabilité suivent les règles belges).")}>
            <Select id="country" name="country" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country">
              {countries.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
            </Select>
          </Field>
        ) : null}
      </div>

      <div className="flex gap-2">
        {step > 0 ? (
          <Button type="button" variant="secondary" onClick={() => setStep((s) => s - 1)} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>{t("Retour")}</Button>
        ) : null}
        {step < 2 ? (
          <Button key="next" type="button" className="flex-1" onClick={next}>
            {t("Continuer")}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button key="submit" type="submit" loading={pending} className="flex-1">{company ? t("Créer mon espace") : t("Créer mon établissement")}</Button>
        )}
      </div>
    </form>
  );
}
