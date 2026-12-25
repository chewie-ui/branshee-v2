"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { deleteOwnBusiness } from "@/server/actions/business";

/**
 * Réglages › Établissement : le propriétaire supprime son entreprise.
 * Volontairement en deux temps, avec le nom à retaper : c'est le seul endroit de l'espace où un clic ferme tout.
 */
export function DeleteBusinessCard({ name }: { name: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = value.trim().toLowerCase() === name.trim().toLowerCase();
  const close = () => { setOpen(false); setValue(""); setError(null); };
  const submit = () => {
    setError(null);
    start(async () => {
      const r = await deleteOwnBusiness(value);
      if (!r.ok) return setError(r.error);
      router.replace("/app");
      router.refresh();
    });
  };
  return (
    <Card className="mt-6 border-danger/40" id="supprimer">
      <CardHeader
        title={t("Supprimer cette entreprise")}
        description={t("Sa page de réservation, sa boutique et son espace se ferment, et elle disparaît de l'annuaire. Un abonnement en cours est résilié automatiquement : vous conservez l'accès jusqu'à l'échéance déjà payée et plus rien ne vous est facturé. Rien n'est effacé définitivement : écrivez-nous si vous voulez la récupérer.")}
      />
      <div className="p-5">
        {!open ? (
          <Button variant="secondary" className="text-danger hover:text-danger" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)}>
            {t("Supprimer cette entreprise")}
          </Button>
        ) : (
          <div className="space-y-3 rounded-xl border border-danger/40 bg-danger-soft p-4">
            <p className="flex gap-2 text-sm">
              <TriangleAlert className="size-5 shrink-0 text-danger" aria-hidden="true" />
              <span>{t("Pour confirmer, saisissez le nom de l'entreprise :")} <strong className="break-all">{name}</strong></span>
            </p>
            <Input value={value} onChange={(e) => setValue(e.target.value)} aria-label={t("Nom de l'entreprise")} autoComplete="off" />
            {error ? <p className="text-sm text-danger" role="alert">{t(error)}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={close}>{t("Annuler")}</Button>
              <Button variant="danger" size="sm" loading={pending} disabled={!ready} onClick={submit}>{t("Supprimer l'entreprise")}</Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
