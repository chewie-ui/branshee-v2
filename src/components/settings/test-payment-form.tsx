"use client";

import { useState, useTransition } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { payTest } from "@/server/actions/billing";

type V = { name: string; street: string; zip: string; city: string; vat: string };

export function TestPaymentForm({ interval, amount, initial }: { interval: "month" | "year"; amount: string; initial: V }) {
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = (k: keyof V, label: string, extra: { hint?: string; autoComplete?: string; required?: boolean; className?: string } = {}) => (
    <Field label={label} htmlFor={`pay-${k}`} hint={extra.hint} className={extra.className}>
      <Input id={`pay-${k}`} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} required={extra.required !== false} autoComplete={extra.autoComplete} />
    </Field>
  );
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader title={`Payer ${amount}`} description="Version de test : aucune carte demandée, rien n'est débité. Sur le vrai Skydev, cette page est celle de Stripe et demande les mêmes informations, plus la carte." />
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          setErr(null);
          start(async () => {
            const r = await payTest({ ...v, interval }).catch(() => ({ ok: false as const, error: "Une erreur est survenue. Réessayez." }));
            if (r.ok) window.location.href = "/app/reglages/abonnement?paiement=ok";
            else setErr(r.error);
          });
        }}
      >
        {f("name", "Nom ou entreprise sur la facture", { autoComplete: "organization" })}
        {f("street", "Rue et numéro", { autoComplete: "address-line1" })}
        <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
          {f("zip", "Code postal", { autoComplete: "postal-code" })}
          {f("city", "Commune", { autoComplete: "address-level2" })}
        </div>
        {f("vat", "N° de TVA", { required: false, hint: "Seulement si vous en avez un." })}
        {err ? <p className="text-sm text-danger" role="alert">{err}</p> : null}
        <Button type="submit" className="w-full" loading={pending}>Simuler le paiement</Button>
        <ButtonLink href="/app/reglages/abonnement" variant="ghost" className="w-full">Annuler</ButtonLink>
      </form>
    </Card>
  );
}
