"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { SOURCES } from "@/lib/sales";
import { saveDeal } from "@/server/actions/sales";
import type { DealView } from "@/server/sales";
import { FollowUpPicker } from "@/components/sales/deal-parts";

/** Les champs d'une fiche, tels que l'action les attend. */
export const dealFields = (d: DealView) => ({
  id: d.id, title: d.title, contactName: d.contactName ?? "", companyName: d.companyName ?? "", email: d.email ?? "", phone: d.phone ?? "", value: d.valueCents ? String(d.valueCents / 100).replace(".", ",") : "",
  source: d.source ?? "", ownerMemberId: d.ownerMemberId ?? "", expectedClose: d.expectedClose ?? "", nextActionDate: d.nextActionDate ?? "", nextAction: d.nextAction ?? "",
});

/** Ajouter ou modifier une personne intéressée : l'essentiel d'abord, le reste replié. */
export function DealForm({ deal, team, me, today, onDone }: { deal?: DealView; team: { id: string; name: string }[]; me: string; today: string; onDone?: () => void }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState(() => (deal ? dealFields(deal) : { id: undefined, title: "", contactName: "", companyName: "", email: "", phone: "", value: "", source: "", ownerMemberId: me, expectedClose: "", nextActionDate: "", nextAction: "" }));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      // La demande peut attendre : à défaut, la fiche porte le nom de la personne.
      const title = f.title.trim() || f.companyName.trim() || f.contactName.trim();
      const r = await saveDeal({ ...f, title }).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." }));
      if (!r.ok) return setError(r.error);
      if (onDone) { onDone(); router.refresh(); } else router.push(`/app/ventes/${r.id}`);
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Card className="grid gap-5 p-5 sm:grid-cols-2">
        <Field label={t("Nom de la personne")} htmlFor="d-contact"><Input id="d-contact" value={f.contactName} onChange={set("contactName")} maxLength={120} placeholder={t("Ex. : Jean Dupont")} autoFocus={!deal} /></Field>
        <Field label={t("Entreprise (facultatif)")} htmlFor="d-company"><Input id="d-company" value={f.companyName} onChange={set("companyName")} maxLength={120} /></Field>
        <Field label={t("Téléphone")} htmlFor="d-phone"><Input id="d-phone" type="tel" value={f.phone} onChange={set("phone")} maxLength={40} placeholder="0470 12 34 56" /></Field>
        <Field label={t("Adresse e-mail")} htmlFor="d-email"><Input id="d-email" type="email" value={f.email} onChange={set("email")} maxLength={200} /></Field>
        <Field label={t("Que souhaite cette personne ?")} htmlFor="d-title"><Input id="d-title" value={f.title} onChange={set("title")} maxLength={120} placeholder={t("Ex. : rénover sa salle de bain")} /></Field>
        <Field label={t("Montant estimé, hors TVA (€)")} htmlFor="d-value"><Input id="d-value" inputMode="decimal" value={f.value} onChange={set("value")} placeholder="0" /></Field>
      </Card>
      {!deal ? (
        <Card className="space-y-4 p-5">
          <h2 className="text-lg font-semibold">{t("Quand la relancer ?")}</h2>
          <FollowUpPicker id="d-next" today={today} value={f.nextActionDate} onPick={(d) => setF((s) => ({ ...s, nextActionDate: d }))} />
          {f.nextActionDate ? <Field label={t("Que faire ce jour-là ? (facultatif)")} htmlFor="d-what"><Input id="d-what" value={f.nextAction} onChange={set("nextAction")} maxLength={200} placeholder={t("Ex. : demander si le devis convient")} /></Field> : null}
        </Card>
      ) : null}
      <Card>
        <details className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-base font-semibold focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">{t("Plus d'informations")}<ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
          <div className="grid gap-5 px-5 pb-5 sm:grid-cols-2">
            <Field label={t("Comment vous a-t-elle connu ?")} htmlFor="d-source"><Select id="d-source" value={f.source} onChange={set("source")}><option value="">{t("Non précisé")}</option>{SOURCES.map((s) => <option key={s} value={s}>{t(s)}</option>)}</Select></Field>
            <Field label={t("Réponse attendue pour le")} htmlFor="d-close"><Input id="d-close" type="date" value={f.expectedClose} onChange={set("expectedClose")} /></Field>
            {team.length > 1 ? <Field label={t("Qui s'en occupe ?")} htmlFor="d-owner"><Select id="d-owner" value={f.ownerMemberId} onChange={set("ownerMemberId")}>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field> : null}
          </div>
        </details>
      </Card>
      {error ? <p role="alert" className="rounded-2xl bg-danger-soft px-5 py-3 text-base text-danger">{t(error)}</p> : null}
      <div className="flex flex-wrap gap-3 max-sm:[&>*]:grow">
        <Button type="submit" loading={pending} className="h-12 px-6 text-base">{t(deal ? "Enregistrer" : "Ajouter cette personne")}</Button>
        <Button type="button" variant="secondary" disabled={pending} className="h-12 px-6 text-base" onClick={() => (onDone ? onDone() : router.push("/app/ventes"))}>{t("Annuler")}</Button>
      </div>
    </form>
  );
}
