"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { parseEuros } from "@/lib/stock";
import { openRegister } from "@/server/actions/pos";

/** Avant la première vente du jour : à quoi sert la caisse, et un seul bouton pour commencer. */
export function OpenDay({ horeca }: { horeca: boolean }) {
  const t = useT();
  const router = useRouter();
  const [cash, setCash] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = cash.trim() ? parseEuros(cash) : 0;
    if (c === null) return setError("Ce montant n'est pas valide. Exemple : 50 ou 12,50.");
    start(async () => {
      const r = await openRegister(c).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." }));
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  };
  return (
    <div className="space-y-4">
      <Card className="p-6 sm:p-8">
        <h2 className="text-xl font-semibold">{t("Votre client paie sur place ? Encaissez-le ici.")}</h2>
        <ol className="mt-6 grid gap-6 lg:grid-cols-3">
          {[
            ["Choisissez ce qu'il achète", "Touchez vos prestations et vos produits, ou saisissez simplement un montant."],
            ["Il paie", "En espèces, Skydev calcule la monnaie à rendre. Par carte, utilisez votre terminal habituel."],
            ["C'est enregistré", "Imprimez le ticket si votre client le souhaite. La vente rejoint votre comptabilité."],
          ].map(([title, text], i) => (
            <li key={title} className="flex gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent-soft-foreground" aria-hidden="true">{i + 1}</span>
              <span><span className="block text-base font-semibold">{t(title!)}</span><span className="mt-1 block text-base text-muted">{t(text!)}</span></span>
            </li>
          ))}
        </ol>
      </Card>
      <Card className="p-6 sm:p-8">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-4" noValidate>
          <div className="min-w-0 flex-1 basis-72">
            <Field label={t("Espèces déjà dans votre tiroir, en euros (facultatif)")} htmlFor="op-cash"><Input id="op-cash" inputMode="decimal" value={cash} onChange={(e) => { setCash(e.target.value); setError(null); }} placeholder="0,00" className="h-14 text-lg" /></Field>
          </div>
          <Button type="submit" loading={pending} className="h-14 px-8 text-lg max-sm:w-full">{t("Commencer la journée")}</Button>
        </form>
        <p className="mt-3 text-base text-muted">{t("Ce montant sert à vérifier vos espèces le soir. Si vous n'acceptez que la carte, laissez le champ vide.")}</p>
        {error ? <p className="mt-3 rounded-2xl bg-danger-soft px-5 py-3 text-base text-danger" role="alert">{t(error)}</p> : null}
      </Card>
      {horeca ? <p className="px-1 text-sm text-muted">{t("Restaurants et cafés : la loi belge peut imposer une caisse enregistreuse certifiée (SCE, « boîte noire »). Cette caisse n'est pas certifiée SCE. Vérifiez avec votre comptable.")}</p> : null}
    </div>
  );
}
