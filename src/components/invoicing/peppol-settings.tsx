"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { connectPeppolAction, disconnectPeppolAction, setPeppolAutoSendAction } from "@/server/actions/sales-peppol";

type Conn = { participantId: string; orgName: string | null; autoSend: boolean; lastError: string | null } | null;
type Msg = { tone: "success" | "danger" | "warning"; text: string } | null;

/**
 * Factures › Paramètres › Peppol : l'entreprise relie son propre compte Peppyrus (gratuit), puis ses factures
 * aux entreprises partent et arrivent toutes seules.
 */
export function PeppolSettings({ conn, canManage, enterpriseNumber }: { conn: Conn; canManage: boolean; enterpriseNumber: string | null }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  type R = { ok: boolean; message?: string; error?: string; warning?: string | null };
  const run = (fn: () => Promise<R>) =>
    start(async () => {
      const r: R = await fn().catch((): R => ({ ok: false, error: "Action impossible. Vérifiez votre connexion." }));
      if (r.ok) {
        setKey("");
        setMsg(r.warning ? { tone: "warning", text: `${r.message} ${r.warning}` } : { tone: "success", text: r.message ?? "Enregistré." });
        router.refresh();
      } else setMsg({ tone: "danger", text: r.error ?? "Action impossible." });
    });

  return (
    <Card id="peppol" className="mt-6 scroll-mt-8">
      <CardHeader
        title="Peppol : factures électroniques"
        description="Obligatoire entre entreprises en Belgique depuis le 1er janvier 2026. Une fois relié, Skydev envoie vos factures aux entreprises par Peppol et reçoit celles de vos fournisseurs."
      />
      <div className="space-y-4 p-5 text-sm">
        {conn ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={conn.lastError ? "danger" : "success"}>{conn.lastError ? "À relier à nouveau" : "Relié"}</Badge>
              <span className="font-medium">{conn.orgName || "Votre entreprise"}</span>
              <span className="text-muted tabular-nums">· identifiant Peppol {conn.participantId}</span>
            </div>
            {conn.lastError ? <p className="text-danger" role="alert">{conn.lastError}</p> : null}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 size-4" checked={conn.autoSend} disabled={!canManage || pending} onChange={(e) => run(() => setPeppolAutoSendAction(e.target.checked))} />
              <span>
                <span className="font-medium">Envoyer automatiquement par Peppol</span>
                <span className="block text-muted">Dès qu&apos;une facture ou une note de crédit est émise pour un client entreprise. Les particuliers reçoivent toujours le PDF.</span>
              </span>
            </label>
            {conn.lastError && canManage ? <KeyForm value={key} onChange={setKey} pending={pending} onSubmit={() => run(() => connectPeppolAction(key))} label="Relier à nouveau" /> : null}
            {canManage ? (
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(disconnectPeppolAction)}>Délier Peppol</Button>
            ) : null}
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Créez un compte gratuit chez Peppyrus, le point d&apos;accès Peppol utilisé par Skydev :{" "}
                <a href="https://customer.peppyrus.be" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover">
                  customer.peppyrus.be <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </li>
              <li>Enregistrez votre entreprise sur Peppol{enterpriseNumber ? <> avec le n° d&apos;entreprise <b className="tabular-nums">{enterpriseNumber}</b></> : null} et validez votre identité quand Peppyrus le demande.</li>
              <li>Déjà inscrit sur Peppol chez un autre logiciel (Accountable, Billit…) ? Retirez d&apos;abord l&apos;inscription là-bas : une entreprise ne peut recevoir que chez un seul fournisseur.</li>
              <li>Dans votre compte Peppyrus, créez une clé API et collez-la ci-dessous.</li>
            </ol>
            {!enterpriseNumber ? <p className="text-warning">Ajoutez d&apos;abord votre n° d&apos;entreprise (BCE) dans les informations de facturation, plus haut.</p> : null}
            {canManage ? <KeyForm value={key} onChange={setKey} pending={pending} onSubmit={() => run(() => connectPeppolAction(key))} label="Relier Peppol" disabled={!enterpriseNumber} /> : <p className="text-muted">Seul un responsable peut relier Peppol.</p>}
            <p className="text-xs text-muted">La clé est chiffrée et ne s&apos;affiche plus jamais. Vous pouvez délier Peppol à tout moment.</p>
          </>
        )}
        {msg ? <p className={msg.tone === "success" ? "text-success" : msg.tone === "warning" ? "text-warning" : "text-danger"} role={msg.tone === "danger" ? "alert" : "status"}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}

function KeyForm({ value, onChange, pending, onSubmit, label, disabled = false }: { value: string; onChange: (v: string) => void; pending: boolean; onSubmit: () => void; label: string; disabled?: boolean }) {
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Field label="Clé API Peppyrus" htmlFor="peppyrus-key" className="flex-1">
        <Input id="peppyrus-key" type="password" autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Collez la clé ici" disabled={disabled} />
      </Field>
      <Button type="submit" loading={pending} disabled={disabled || value.trim().length < 16} icon={<Network className="size-4" aria-hidden="true" />}>{label}</Button>
    </form>
  );
}
