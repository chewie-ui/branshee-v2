"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { saveBillingClient } from "@/server/actions/invoicing";
import type { CustomerOption } from "@/server/invoicing";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

/** Création d'un client sans quitter l'écran : éditeur de devis/factures et import d'un devis. */
export function NewClientForm({ onCreated, plain = false }: { plain?: boolean; onCreated: (c: CustomerOption) => void }) {
  const t = useT();
  const [v, setV] = useState({ name: "", company: "", email: "", phone: "", vatNumber: "", street: "", postalCode: "", city: "", country: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pro, setPro] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = (k: keyof typeof v, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`nc-${k}`} error={errors[k]}>
      <Input id={`nc-${k}`} value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} aria-invalid={!!errors[k] || undefined} {...extra} />
    </Field>
  );
  return (
    <div className={cn("space-y-4", !plain && "rounded-lg border border-border bg-surface-muted p-4")}>
      {f("name", t("Nom et prénom"), { autoComplete: "name" })}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {f("email", t("Email"), { type: "email" })}
        {f("phone", t("Téléphone"), { type: "tel" })}
      </div>
      {f("street", t("Rue et numéro"))}
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
        {f("postalCode", t("Code postal"), { inputMode: "numeric" })}
        {f("city", t("Ville"))}
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"><input type="checkbox" className="size-5" checked={pro} onChange={(e) => { setPro(e.target.checked); if (!e.target.checked) setV((o) => ({ ...o, company: "", vatNumber: "" })); }} />{t("C'est une entreprise")}</label>
      {pro ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {f("company", t("Nom de l'entreprise"), { autoComplete: "organization" })}
          {f("vatNumber", t("TVA / N° d'entreprise"), { placeholder: "BE0123456789" })}
        </div>
      ) : null}
      {msg ? <p className="text-sm text-danger" role="alert">{msg}</p> : null}
      <Button
        className="max-sm:w-full"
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
