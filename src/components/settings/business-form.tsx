"use client";

import { Field, Input, Textarea } from "@/components/ui/field";
import { saveBusinessInfo } from "@/server/actions/settings";
import { ProfessionPicker } from "@/components/ui/profession-picker";
import { SettingsForm } from "./settings-form";
import { useT } from "@/components/app-locale";

type B = { name: string; businessType: string; description: string; email: string; phone: string };

/** Les informations de l'établissement, en deux parties. Chacune s'enregistre séparément. */
export function BusinessForm({ b, professions, part }: { b: B; professions: string[]; part: "identity" | "contact" }) {
  const t = useT();
  return (
    <SettingsForm action={saveBusinessInfo}>
      {(err) => (
        <div className="space-y-5">
          <input type="hidden" name="part" value={part} />
          {part === "identity" ? (
            <>
              <Field label={t("Nom de l'établissement")} htmlFor="name" error={err.name}>
                <Input id="name" name="name" defaultValue={b.name} maxLength={80} aria-invalid={!!err.name || undefined} />
              </Field>
              <Field label={t("Métier")} htmlFor="businessType" error={err.businessType} hint={professions.some((p) => p.toLowerCase() === b.businessType.toLowerCase()) || !b.businessType ? undefined : t("Actuel : « {job} », hors liste. Choisissez le métier le plus proche.", { job: b.businessType })}>
                <ProfessionPicker id="businessType" name="businessType" options={professions} defaultValue={b.businessType} invalid={!!err.businessType} />
              </Field>
              <Field label={t("Présentation")} htmlFor="description" hint={t("Deux ou trois phrases, affichées dans l'annuaire et dans les résultats Google.")}>
                <Textarea id="description" name="description" defaultValue={b.description} rows={4} maxLength={1000} />
              </Field>
            </>
          ) : (
            <>
              <Field label={t("E-mail de contact")} htmlFor="email" error={err.email} hint={t("Les réponses des clients aux e-mails arrivent ici.")}>
                <Input id="email" name="email" type="email" defaultValue={b.email} aria-invalid={!!err.email || undefined} />
              </Field>
              <Field label={t("Téléphone")} htmlFor="phone" error={err.phone} hint={t("Affiché sur votre page et dans les e-mails envoyés aux clients.")}>
                <Input id="phone" name="phone" type="tel" defaultValue={b.phone} />
              </Field>
            </>
          )}
        </div>
      )}
    </SettingsForm>
  );
}
