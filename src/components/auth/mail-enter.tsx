"use client";

import { useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { enterFromMail } from "@/server/actions/mail-login";

/** Ouvre l'espace dès l'arrivée ; le bouton reste là si l'ouverture automatique ne part pas. */
export function MailEnter({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const done = useRef(false);
  const go = () => start(async () => { await enterFromMail(token); });
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Card className="p-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">Ouverture de votre espace…</h1>
      <p className="mt-2 text-sm text-muted">Pas besoin de mot de passe : ce lien vient de votre e-mail.</p>
      <Button type="button" onClick={go} loading={pending} className="mt-5 w-full">Ouvrir mon espace</Button>
    </Card>
  );
}
