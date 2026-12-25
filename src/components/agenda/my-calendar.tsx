"use client";

import { useState, useTransition } from "react";
import { CalendarCheck, CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/app-locale";
import { addToMyGoogle } from "@/server/actions/integrations";

/** Google Agenda relié : ce rendez-vous y est, ou on l'y ajoute d'un seul clic. */
export function AddToMyGoogle({ id, added }: { id: string; added: boolean }) {
  const t = useT();
  const [state, setState] = useState<"ok" | "off" | "reconnect" | "error" | null>(added ? "ok" : null);
  const [pending, start] = useTransition();
  if (state === "ok")
    return <p className="flex items-center gap-2 text-sm font-medium text-success" role="status"><CalendarCheck className="size-5" aria-hidden="true" />{t("Dans votre Google Agenda")}</p>;
  return (
    <div className="space-y-2">
      <Button variant="secondary" loading={pending} icon={<CalendarPlus className="size-4" aria-hidden="true" />} onClick={() => start(async () => { setState((await addToMyGoogle(id)).result); })}>{t("Ajouter à mon Google Agenda")}</Button>
      {state ? <p className="text-sm text-danger" role="alert">{state === "reconnect" ? t("Google n'accepte plus la connexion. Reconnectez votre agenda dans Réglages › Google Agenda.") : t("Google n'a pas répondu. Réessayez dans un instant.")}</p> : null}
    </div>
  );
}
