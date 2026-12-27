"use client";

import { useState, useTransition } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useSheetDone } from "@/components/settings/rows";
import { useT } from "@/components/app-locale";
import { setMyClockPin } from "@/server/actions/clock-kiosk";

/** Mon compte › Code de pointage : le code à taper sur la borne (tablette) de l'établissement. */
export function ClockPinCard({ hasPin }: { hasPin: boolean }) {
  const t = useT();
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [has, setHas] = useState(hasPin);
  const [pending, start] = useTransition();
  const done = useSheetDone();
  return (
    <Card>
      <CardHeader title={t("Code de pointage")} description={has ? t("Votre code est enregistré. Vous pouvez le changer à tout moment.") : t("Le code à saisir sur la tablette de pointage de votre lieu de travail (4 à 6 chiffres).")} />
      <form
        className="flex flex-wrap items-end gap-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await setMyClockPin(pin);
            setMsg(r.ok ? { ok: true, text: r.message ?? "" } : { ok: false, text: r.error });
            if (r.ok) { setPin(""); setHas(true); done(); }
          });
        }}
      >
        <Field label={has ? t("Nouveau code") : t("Code")} htmlFor="clock-pin" className="w-40">
          <Input id="clock-pin" type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} required />
        </Field>
        <Button type="submit" size="sm" loading={pending} disabled={pin.length < 4}>{has ? t("Changer le code") : t("Enregistrer le code")}</Button>
        {msg ? <p className={msg.ok ? "w-full text-sm text-success" : "w-full text-sm text-danger"} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      </form>
    </Card>
  );
}
