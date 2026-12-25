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
 * aux entreprises partent et arrivent automatiquement.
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
            <p>Peppol se relie une seule fois, en 3 étapes, sur le site gratuit de Peppyrus. Comptez 10 minutes, plus le temps que Peppyrus vérifie votre entreprise (souvent un jour).</p>
            <figure>
              <video controls playsInline preload="none" poster="/videos/peppol-tuto.jpg" className="aspect-video w-full rounded-lg border border-border bg-surface-muted" aria-label="Vidéo : relier Peppol étape par étape">
                <source src="/videos/peppol-tuto.mp4" type="video/mp4" />
                <track kind="captions" src="/videos/peppol-tuto.vtt" srcLang="fr" label="Français" />
              </video>
              <figcaption className="mt-1.5 text-xs text-muted">La vidéo montre tout, clic par clic (1 min 30). Entreprise fictive : chez Peppyrus, l&apos;affichage peut légèrement varier.</figcaption>
            </figure>
            <ol className="space-y-3">
              {[
                {
                  title: "Créez votre compte Peppyrus",
                  body: (
                    <>
                      Allez sur{" "}
                      <a href="https://customer.peppyrus.be" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover">customer.peppyrus.be <ExternalLink className="size-3.5" aria-hidden="true" /></a>
                      , créez un compte gratuit et complétez les informations de votre entreprise : nom, adresse et numéro de TVA. Vous pouvez mettre le site en français en bas de la page (FR).
                    </>
                  ),
                },
                {
                  title: "Inscrivez votre entreprise sur Peppol",
                  body: (
                    <>
                      Dans le menu du haut, cliquez sur <b>Identification Peppol</b>, puis sur <b>Créer un nouveau participant</b>. Votre numéro d&apos;entreprise{enterpriseNumber ? <> (<b className="tabular-nums">0208:{enterpriseNumber}</b>)</> : null} est déjà rempli : cliquez sur <b>Vérifier</b>, puis suivez les écrans jusqu&apos;à la confirmation de votre identité. Quand Peppyrus a tout approuvé, il affiche <b>Recevoir documents</b> et <b>Envoyer les documents</b> en vert. Si Peppyrus propose aussi de créer le participant avec votre numéro de TVA (9925:BE…), acceptez : vos fournisseurs vous trouveront plus facilement.
                    </>
                  ),
                },
                {
                  title: "Copiez votre clé et collez-la ici",
                  body: (
                    <>
                      Dans le menu du haut, cliquez sur <b>Organisation</b>, puis à gauche sur <b>API</b>. Cliquez sur le bouton bleu <b>Générer une nouvelle clé API</b>. La clé apparaît sous <b>Les clés API actives</b> : cliquez sur l&apos;icône de copie (les deux petits carrés) à côté, puis collez-la dans le champ ci-dessous.
                    </>
                  ),
                },
              ].map((x, i) => (
                <li key={x.title} className="flex gap-3 rounded-lg border border-border p-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground" aria-hidden="true">{i + 1}</span>
                  <div><p className="font-medium">{x.title}</p><p className="mt-0.5 text-muted">{x.body}</p></div>
                </li>
              ))}
            </ol>
            <p className="text-muted">Déjà inscrit sur Peppol chez un autre logiciel (Accountable, Billit…) ? Retirez d&apos;abord l&apos;inscription là-bas : une entreprise ne peut recevoir ses factures Peppol que chez un seul fournisseur.</p>
            {!enterpriseNumber ? <p className="text-warning">Ajoutez d&apos;abord votre n° d&apos;entreprise (BCE) dans les informations de facturation, plus haut.</p> : null}
            {canManage ? <KeyForm value={key} onChange={setKey} pending={pending} onSubmit={() => run(() => connectPeppolAction(key))} label="Relier Peppol" disabled={!enterpriseNumber} /> : <p className="text-muted">Seul un responsable peut relier Peppol.</p>}
            <p className="text-xs text-muted">La clé est chiffrée et ne s&apos;affiche plus jamais. Vous pouvez délier Peppol à tout moment.</p>
            <p className="text-sm">Vous bloquez sur une étape ?{" "}<button type="button" className="font-medium text-accent hover:underline" onClick={() => window.dispatchEvent(new Event("sky-assistance"))}>Demandez à l&apos;Assistance</button> : elle vous guide, et si besoin quelqu&apos;un de l&apos;équipe le fait avec vous.</p>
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
