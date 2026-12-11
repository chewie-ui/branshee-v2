"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { saveBillingClient } from "@/server/actions/invoicing";
import type { CustomerOption } from "@/server/invoicing";
import { useT } from "@/components/app-locale";

/** Création d'un client sans quitter l'écran : éditeur de devis/factures et import d'un devis. */
export function NewClientForm({ onCreated }: { onCreated: (c: CustomerOption) => void }) {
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
