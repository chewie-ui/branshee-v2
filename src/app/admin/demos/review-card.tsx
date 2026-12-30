"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { resetReviewDemo, saveReviewPassword } from "@/server/actions/review-account";

export function ReviewCard({ email, ready, seededAt }: { email: string; ready: boolean; seededAt: string | null }) {
  const [value, setValue] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  const run = (f: () => Promise<{ ok: boolean; error?: string; message?: string }>) => go(async () => {
    const r = await f().catch(() => ({ ok: false, error: "Action impossible. Réessayez.", message: undefined }));
    setNote({ ok: r.ok, text: (r.ok ? r.message : r.error) ?? "" });
    if (r.ok) setValue("");
  });
  return (
    <Card className="mb-6">
      <CardHeader title="Compte de contrôle pour Apple" description="Un faux salon de coiffure, pour la personne d'Apple qui vérifie l'application. Rien n'en sort : ni e-mail, ni message. Il est remis à neuf chaque jour vers midi." />
      <div className="space-y-4 p-5">
        <p className="text-sm">{ready ? <>Le compte est actif{seededAt ? `, remis à neuf le ${seededAt}` : ""}.</> : "Le compte n'existe pas encore : choisissez un mot de passe pour le créer."}</p>
        <p className="text-sm">Identifiant à indiquer dans App Store Connect : <strong className="break-all select-all">{email}</strong></p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => saveReviewPassword(value)); }}>
          <label className="min-w-0 flex-1 basis-64 text-sm font-medium">{ready ? "Nouveau mot de passe" : "Mot de passe"} (12 caractères minimum)
            <Input className="mt-1.5" type="password" autoComplete="new-password" minLength={12} maxLength={200} required value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <Button type="submit" loading={pending}>{ready ? "Changer le mot de passe" : "Créer le compte"}</Button>
          {ready ? <Button type="button" variant="secondary" disabled={pending} onClick={() => run(resetReviewDemo)}>Remettre à neuf</Button> : null}
        </form>
        {note ? <p role="status" className={note.ok ? "text-sm text-success" : "text-sm text-danger"}>{note.text}</p> : null}
      </div>
    </Card>
  );
}
