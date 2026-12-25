"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { sendPeppolAction } from "@/server/actions/sales-peppol";

type Status = { status: string; reason: string | null; sentAt: string | null; partyPeppolId: string | null } | null;

const LABEL: Record<string, [string, "neutral" | "accent" | "success" | "warning" | "danger"]> = {
  sending: ["Envoi en cours", "accent"],
  sent: ["Envoyée, en attente de remise", "accent"],
  delivered: ["Remise au client", "success"],
  not_on_peppol: ["Client pas encore sur Peppol", "warning"],
  failed: ["Envoi en échec", "danger"],
  blocked: ["À corriger", "danger"],
  rejected: ["Refusée par le réseau", "danger"],
};

/** Carte « Facture électronique (Peppol) » d'une facture ou note de crédit émise. */
export function PeppolDocPanel({ documentId, connected, b2b, missing, status, canManage, number }: { documentId: string; connected: boolean; b2b: boolean; missing: string[]; status: Status; canManage: boolean; number: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await sendPeppolAction(documentId).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      router.refresh();
    });
  const lbl = status ? LABEL[status.status] : null;
  const done = status?.status === "sent" || status?.status === "delivered" || status?.status === "sending";

  return (
    <Card>
      <CardHeader title="Facture électronique (Peppol)" description="Obligatoire entre entreprises en Belgique depuis 2026." />
      <div className="space-y-3 p-5 text-sm">
        {!b2b ? (
          <p className="text-muted">Client particulier : pas de Peppol, le PDF suffit.</p>
        ) : missing.length ? (
          <p className="text-warning">Il manque : {missing.join(", ")}. Complétez la fiche du client et les réglages de Factures, puis faites une nouvelle facture.</p>
        ) : !connected ? (
          <>
            <p className="text-muted">Reliez Peppol une seule fois : vos factures aux entreprises seront ensuite envoyées automatiquement.</p>
            {canManage ? <Link href="/app/factures/reglages#peppol" className="inline-flex h-9 items-center rounded-lg bg-accent px-3 font-medium text-accent-foreground hover:bg-accent-hover">Relier Peppol</Link> : null}
          </>
        ) : (
          <>
            {lbl ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={lbl[1]}>{lbl[0]}</Badge>
                {status?.sentAt ? <span className="text-xs text-muted">le {new Date(status.sentAt).toLocaleString("fr-BE", { dateStyle: "short", timeStyle: "short" })}</span> : null}
              </div>
            ) : (
              <p className="text-muted">Pas encore envoyée par Peppol.</p>
            )}
            {status?.reason && !done ? <p className={status.status === "not_on_peppol" ? "text-muted" : "text-danger"}>{status.reason}</p> : null}
            {canManage && !done ? (
              <Button size="sm" onClick={send} loading={pending} icon={<Send className="size-4" aria-hidden="true" />}>{status ? "Réessayer" : "Envoyer par Peppol"}</Button>
            ) : null}
          </>
        )}
        {b2b && !missing.length ? (
          <a href={`/app/factures/${documentId}/ubl`} download className="block text-xs font-medium text-accent hover:text-accent-hover">Télécharger le fichier Peppol ({number}.xml)</a>
        ) : null}
        {msg ? <p className={msg.ok ? "text-success" : "text-danger"} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}
