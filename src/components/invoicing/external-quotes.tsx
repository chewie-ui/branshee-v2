"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Trash2, Upload, UserPlus } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NewClientForm } from "@/components/invoicing/new-client-form";
import type { CustomerOption } from "@/server/invoicing";
import { shrink } from "@/lib/shrink-image";
import { addExternalQuote, deleteExternalQuote, setExternalQuoteStatus } from "@/server/actions/external-quotes";

type Row = { id: string; date: string; number: string | null; clientName: string | null; amountCents: number | null; status: "sent" | "accepted" | "refused"; note: string | null; files: number };
const STATUS = { sent: "Envoyé", accepted: "Accepté", refused: "Refusé" } as const;
const fr = (d: string) => d.split("-").reverse().join("/");
const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
const input = "h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/** Devis déjà faits ailleurs : on dépose le PDF, on recopie le client, le n° et le montant, on suit la réponse. */
const label = (c: CustomerOption) => (c.company ? `${c.company} (${c.name})` : c.name);

export function ExternalQuotes({ rows, canManage, today, customers: initialCustomers, clientWord }: { rows: Row[]; canManage: boolean; today: string; customers: CustomerOption[]; clientWord: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState("");
  const [newClient, setNewClient] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  // Le bouton « Importer un devis (PDF) » du haut de la page mène ici : on ouvre le formulaire directement.
  useEffect(() => {
    const openForm = () => { setOpen(true); setMsg(null); };
    const onClick = (e: MouseEvent) => { if ((e.target as HTMLElement | null)?.closest?.('a[href$="#devis-ailleurs"]')) openForm(); };
    if (location.hash === "#devis-ailleurs") openForm();
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const submit = (fd: FormData) =>
    start(async () => {
      setMsg(null);
      fd.set("customerId", customerId);
      // Les photos sont réduites ici avant l'envoi : plusieurs pages passent sans dépasser la limite.
      fd.delete("file");
      for (const f of picked) fd.append("file", await shrink(f), f.name);
      const r = await addExternalQuote(fd).catch(() => ({ ok: false as const, error: "Envoi impossible : fichiers trop lourds ou connexion coupée." }));
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      form.current?.reset(); setPicked([]); setCustomerId(""); setNewClient(false); setOpen(false);
      setMsg({ ok: true, text: "Devis ajouté." });
      router.refresh();
    });

  return (
    <Card className="mt-6 scroll-mt-24" id="devis-ailleurs">
      <CardHeader title={`Devis déjà faits ailleurs (${rows.length})`} description="Vos anciens devis (Word, autre logiciel…) : déposez le PDF et recopiez l'essentiel. Ils ne changent pas la numérotation de vos devis Skydev." />
      {canManage ? (
        <div className="p-5">
          {!open ? (
            <Button variant="secondary" onClick={() => { setOpen(true); setMsg(null); }} icon={<Upload className="size-4" aria-hidden="true" />}>Importer un devis (PDF)</Button>
          ) : (
            <form ref={form} action={submit} className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label>
                  <span className="mb-1.5 block text-sm font-medium">Le PDF ou les photos du devis</span>
                  <span className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 text-sm hover:bg-surface-muted">
                    <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />{picked.length ? "Ajouter d'autres pages" : "Choisir un ou plusieurs fichiers"}
                    <input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const add = [...(e.target.files ?? [])]; e.target.value = ""; setPicked((l) => [...l, ...add].slice(0, 8)); }} />
                  </span>
                </label>
                {picked.length ? (
                  <ul className="mt-2 space-y-1">
                    {picked.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">Page {i + 1} : {f.name}</span>
                        <button type="button" aria-label={`Retirer ${f.name}`} onClick={() => setPicked((l) => l.filter((_, j) => j !== i))} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-4" aria-hidden="true" /></button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1.5 text-xs text-muted">Un devis papier en plusieurs pages ? Ajoutez une photo par page (8 au maximum).</p>}
                <p className="mt-1.5 text-xs text-muted">Vous voulez un devis Skydev que vous pouvez modifier ? <Link href="/app/factures/nouvelle?type=devis#scanner" className="font-medium text-accent hover:underline">Scannez-le : l&apos;IA le recopie pour vous</Link>.</p>
              </div>
              <div className="sm:col-span-2">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="xq-client" className="text-sm font-medium">{clientWord.charAt(0).toUpperCase() + clientWord.slice(1)}</label>
                  <Button type="button" size="sm" variant="ghost" icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setNewClient((v) => !v)}>Nouveau {clientWord}</Button>
                </div>
                <select id="xq-client" value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={input}>
                  <option value="">Choisir…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
                </select>
                {!customers.length && !newClient ? <p className="mt-1.5 text-xs text-muted">Aucun {clientWord} pour l&apos;instant : créez-le avec « Nouveau {clientWord} ».</p> : null}
                {newClient ? (
                  // Entrée dans la fiche client ne doit pas valider tout le devis.
                  <div className="mt-3" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}>
                    <NewClientForm
                      onCreated={(c) => {
                        setCustomers((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)));
                        setCustomerId(c.id);
                        setNewClient(false);
                      }}
                    />
                  </div>
                ) : null}
              </div>
              <label><span className="mb-1.5 block text-sm font-medium">N° du devis</span><input name="number" className={input} autoComplete="off" /></label>
              <label><span className="mb-1.5 block text-sm font-medium">Date</span><input name="date" type="date" defaultValue={today} className={input} /></label>
              <label><span className="mb-1.5 block text-sm font-medium">Montant TVA comprise (€)</span><input name="amount" inputMode="decimal" placeholder="ex. 450,00" className={input} /></label>
              <label><span className="mb-1.5 block text-sm font-medium">Réponse du client</span>
                <select name="status" defaultValue="sent" className={input}><option value="sent">Envoyé, en attente</option><option value="accepted">Accepté</option><option value="refused">Refusé</option></select>
              </label>
              <label><span className="mb-1.5 block text-sm font-medium">Note (facultatif)</span><input name="note" className={input} /></label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit" loading={pending}>Ajouter le devis</Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
              </div>
            </form>
          )}
          {msg ? <p role="status" className={`mt-3 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p> : null}
        </div>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.clientName || "Client non précisé"}{r.number ? <span className="font-normal text-muted"> · n° {r.number}</span> : null}</p>
                <p className="text-xs text-muted">{fr(r.date)}{r.amountCents != null ? ` · ${eur(r.amountCents)}` : ""}{r.note ? ` · ${r.note}` : ""}</p>
              </div>
              {Array.from({ length: r.files }, (_, i) => (
                <a key={i} href={`/app/factures/devis/ailleurs/${r.id}${i ? `?n=${i + 1}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-accent hover:bg-surface-muted"><FileText className="size-4" aria-hidden="true" />{r.files > 1 ? `Page ${i + 1}` : "Voir"}</a>
              ))}
              {canManage ? (
                <>
                  <select aria-label="Réponse du client" value={r.status} onChange={(e) => start(async () => { await setExternalQuoteStatus(r.id, e.target.value as Row["status"]); router.refresh(); })} className="h-9 rounded-lg border border-border bg-surface px-2 text-sm">
                    {(Object.keys(STATUS) as Row["status"][]).map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}
                  </select>
                  <button type="button" aria-label="Supprimer ce devis" onClick={() => { if (confirm("Supprimer ce devis importé ?")) start(async () => { await deleteExternalQuote(r.id); router.refresh(); }); }} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" aria-hidden="true" /></button>
                </>
              ) : <span className="text-muted">{STATUS[r.status]}</span>}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
