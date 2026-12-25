"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { parseEuros } from "@/lib/stock";
import { closeRegister } from "@/server/actions/pos";
import { eur } from "@/components/pos/pos-register";

/** Fin de journée : compter le tiroir, voir l'écart, terminer. */
export function CloseDay({ expected, usesCash }: { expected: number; usesCash: boolean }) {
  const t = useT();
  const router = useRouter();
  // Aucune espèce dans la journée : rien à compter.
  const [counted, setCounted] = useState(usesCash ? "" : "0");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = counted.trim() ? parseEuros(counted) : null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (c === null) return setError("Indiquez le montant compté dans votre tiroir.");
    start(async () => {
      const r = await closeRegister({ countedCashCents: c, note }).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." }));
      if (!r.ok) return setError(r.error);
      router.push(`/app/caisse/clotures?z=${r.id}`);
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {usesCash ? (
        <Card className="space-y-4 p-5">
          <div><h2 className="text-lg font-semibold">{t("Comptez les espèces de votre tiroir")}</h2><p className="text-base text-muted">{t("Il devrait contenir {montant}.", { montant: eur(expected) })}</p></div>
          <Field label={t("Montant compté, en euros")} htmlFor="cl-count"><Input id="cl-count" inputMode="decimal" value={counted} onChange={(e) => { setCounted(e.target.value); setError(null); }} placeholder="0,00" className="h-14 text-xl tabular-nums" autoFocus /></Field>
          {c !== null ? <p className={cn("rounded-2xl px-5 py-3 text-base font-semibold", c === expected ? "bg-success-soft text-success" : "bg-warning-soft text-warning")} role="status">{c === expected ? t("Le compte est juste.") : t(c > expected ? "Il y a {montant} de trop." : "Il manque {montant}.", { montant: eur(Math.abs(c - expected)) })}</p> : null}
          <Field label={t("Remarque (facultatif)")} htmlFor="cl-note"><Input id="cl-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="h-12" /></Field>
        </Card>
      ) : null}
      {error ? <p className="rounded-2xl bg-danger-soft px-5 py-3 text-base text-danger" role="alert">{t(error)}</p> : null}
      <div className="flex flex-wrap gap-3 max-sm:[&>*]:grow">
        <Button type="submit" loading={pending} className="h-14 px-8 text-lg">{t("Terminer la journée")}</Button>
        <Button type="button" variant="secondary" disabled={pending} className="h-14 px-8 text-lg" onClick={() => router.push("/app/caisse")}>{t("Continuer à encaisser")}</Button>
      </div>
    </form>
  );
}
