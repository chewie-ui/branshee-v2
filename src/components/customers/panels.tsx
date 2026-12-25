"use client";

import { useBrandName } from "@/components/brand-context";

import { useActionState, useEffect, useState, useTransition } from "react";
import { ChevronDown, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { submitKeepingValues } from "@/lib/form";
import { useT } from "@/components/app-locale";
import { setArchived } from "@/server/actions/physio";
import {
  createCustomer,
  deleteCustomerAndLeave,
  mergeCustomers,
  reassignAppointment,
  saveAltContacts,
  saveContact,
  saveGeneralInfo,
  searchCustomers,
  setCustomerBlocked,
  type CustomerState,
} from "@/server/actions/customers";

const Saved = ({ state }: { state: CustomerState }) => (state?.ok ? <span className="text-sm text-success" role="status">{"Enregistré."}</span> : state?.error ? <span className="text-sm text-danger" role="alert">{state.error}</span> : null);

export function ContactForm({ customerId, c, hasAccount = false, term = "client" }: { customerId: string; c: { firstName: string; lastName: string; email: string; phone: string }; hasAccount?: boolean; term?: string }) {
  const t = useT();
  const brandName = useBrandName();
  const [state, action, pending] = useActionState<CustomerState, FormData>(saveContact.bind(null, customerId), undefined);
  const err = state?.fieldErrors ?? {};
  return (
    <Card>
      <form onSubmit={submitKeepingValues(action)} className="space-y-4 p-5" noValidate>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Prénom" htmlFor="c-first" error={err.firstName}><Input id="c-first" name="firstName" defaultValue={c.firstName} aria-invalid={!!err.firstName || undefined} /></Field>
          <Field label="Nom" htmlFor="c-last"><Input id="c-last" name="lastName" defaultValue={c.lastName} /></Field>
        <Field label="Email" htmlFor="c-email" error={err.email}><Input id="c-email" name="email" type="email" defaultValue={c.email} placeholder={t("prenom@exemple.be")} aria-invalid={!!err.email || undefined} /></Field>
        <Field label={t("Téléphone")} htmlFor="c-phone"><Input id="c-phone" name="phone" type="tel" defaultValue={c.phone} /></Field>
        </div>
        <p className="text-sm text-muted">
          {hasAccount
            ? `Ce ${term} a un compte ${brandName} : ces coordonnées ne changent que votre fiche, pas son compte.`
            : t("L'e-mail et le téléphone rattachent ses futurs rendez-vous à cette fiche.")}
        </p>
        <div className="flex items-center justify-end gap-3"><Saved state={state} /><Button type="submit" loading={pending}>{t("Enregistrer")}</Button></div>
      </form>
    </Card>
  );
}

export function AltContactsForm({ customerId, c }: { customerId: string; c: { altName: string; altEmail: string; altPhone: string } }) {
  const t = useT();
  const [state, action, pending] = useActionState<CustomerState, FormData>(saveAltContacts.bind(null, customerId), undefined);
  const err = state?.fieldErrors ?? {};
  return (
    <Card>
      <details className="group" open={!!(c.altName || c.altEmail || c.altPhone)}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">{t("Autre nom, e-mail ou téléphone")}<ChevronDown className="ml-auto size-5 text-muted transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
      <form onSubmit={submitKeepingValues(action)} className="space-y-4 px-5 pb-5" noValidate>
        <Field label={t("Autre nom / surnom")} htmlFor="a-name"><Input id="a-name" name="altName" defaultValue={c.altName} placeholder={t("Ex. surnom, nom de jeune fille…")} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("Autre email")} htmlFor="a-email" error={err.altEmail}><Input id="a-email" name="altEmail" type="email" defaultValue={c.altEmail} aria-invalid={!!err.altEmail || undefined} /></Field>
        <Field label={t("Autre téléphone")} htmlFor="a-phone"><Input id="a-phone" name="altPhone" type="tel" defaultValue={c.altPhone} /></Field>
        </div>
        <div className="flex items-center justify-end gap-3"><Saved state={state} /><Button type="submit" size="sm" variant="secondary" loading={pending}>{t("Enregistrer")}</Button></div>
      </form>
      </details>
    </Card>
  );
}

export function GeneralNotes({ customerId, initial, canManage }: { customerId: string; initial: string; canManage: boolean }) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Card data-tour="customer-general">
      <CardHeader title={t("Notes générales")} description={t("Ce qu'il faut savoir à chaque visite.")} />
      <div className="space-y-3 p-5">
        <Textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} maxLength={5000} readOnly={!canManage} placeholder={t("Ex. allergique aux arachides, préfère le matin, fidèle depuis 2019…")} aria-label={t("Notes générales")} />
        {canManage ? (
          <div className="flex items-center justify-end gap-3">
            {value === saved && saved !== initial ? <span className="text-sm text-success" role="status">{t("Enregistré.")}</span> : null}
            <Button size="sm" variant="secondary" disabled={value === saved} loading={pending} onClick={() => start(async () => { const r = await saveGeneralInfo(customerId, value); if (r.ok) setSaved(value); })}>{t("Enregistrer")}</Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** Gérer la fiche : une action par ligne, avec ce qu'elle fait. */
export function CustomerActions({ customerId, name, blocked, blockedReason, term, archived, exportHref }: { customerId: string; name: string; blocked: boolean; blockedReason: string; term: string; /** Dossier de soins seulement. */ archived?: boolean; exportHref?: string }) {
  const t = useT();
  const [mode, setMode] = useState<"block" | "merge" | "delete" | null>(null);
  const [reason, setReason] = useState(blockedReason);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const line = (title: string, text: string, action: React.ReactNode, more?: React.ReactNode) => (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_14rem]"><p className="font-medium">{title}</p><p className="text-sm text-muted">{text}</p></div>
        {action}
      </div>
      {more ? <div className="mt-4">{more}</div> : null}
    </li>
  );
  return (
    <Card>
      <ul className="divide-y divide-border">
        {blocked
          ? line(t("Réservation en ligne bloquée"), `Ce ${term} ne peut plus réserver en ligne${blockedReason ? ` (${blockedReason})` : ""}.`, <Button variant="secondary" loading={pending} onClick={() => start(async () => void (await setCustomerBlocked(customerId, false, "")))}>{t("Débloquer")}</Button>)
          : line(t("Bloquer la réservation en ligne"), `Ce ${term} ne pourra plus prendre rendez-vous lui-même.`, mode === "block" ? null : <Button variant="secondary" onClick={() => setMode("block")}>{t("Bloquer")}</Button>, mode === "block" ? (
              <div className="space-y-3">
                <Field label={t("Motif (facultatif, interne)")} htmlFor="block-reason"><Input id="block-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={t("Ex. absences répétées")} /></Field>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setMode(null)}>{t("Annuler")}</Button>
                  <Button variant="danger" loading={pending} onClick={() => start(async () => { await setCustomerBlocked(customerId, true, reason); setMode(null); })}>{t("Bloquer")}</Button>
                </div>
              </div>
            ) : null)}
        {archived !== undefined ? line(archived ? t("Dossier archivé") : t("Archiver le dossier"), archived ? t("Il reste consultable. Réactivez-le si le patient revient.") : t("Il reste consultable, mais sort des dossiers actifs."), <Button variant="secondary" loading={pending && !mode} onClick={() => start(async () => { setError(null); const r = await setArchived(customerId, !archived); if (!r.ok) setError(r.error); })}>{archived ? t("Réactiver") : t("Archiver")}</Button>, error && mode !== "delete" ? <p className="text-sm text-danger" role="alert">{error}</p> : null) : null}
        {line(t("Fusionner avec une autre fiche"), t("Pour une personne enregistrée deux fois."), mode === "merge" ? null : <Button variant="secondary" onClick={() => setMode("merge")}>{t("Fusionner")}</Button>, mode === "merge" ? <MergePicker customerId={customerId} name={name} term={term} onCancel={() => setMode(null)} /> : null)}
        {exportHref ? line(t("Exporter le dossier complet"), t("Un fichier JSON avec tout ce que contient la fiche."), <a href={exportHref} download className="inline-flex h-10 items-center rounded-lg border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{t("Exporter")}</a>) : null}
        {line(t("Supprimer la fiche"), t("Son dossier et tous ses rendez-vous sont supprimés, définitivement."), mode === "delete" ? null : <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setMode("delete")}>{t("Supprimer")}</Button>, mode === "delete" ? (
          <div className="space-y-3 rounded-2xl bg-danger-soft p-4">
            <p className="text-sm text-danger">Supprimer définitivement {name}, son dossier et tous ses rendez-vous ?</p>
            {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setMode(null)} disabled={pending}>{t("Non")}</Button>
              <Button variant="danger" loading={pending} onClick={() => start(async () => { setError(null); await deleteCustomerAndLeave(customerId); })}>{t("Oui, supprimer")}</Button>
            </div>
          </div>
        ) : null)}
      </ul>
    </Card>
  );
}

function useCustomerSearch(excludeId?: string) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Awaited<ReturnType<typeof searchCustomers>>>([]);
  useEffect(() => {
    if (query.trim().length < 2) return;
    const t = setTimeout(async () => setResults(await searchCustomers(query, excludeId)), 200);
    return () => clearTimeout(t);
  }, [query, excludeId]);
  return { query, setQuery, results: query.trim().length < 2 ? [] : results };
}

function MergePicker({ customerId, name, term, onCancel }: { customerId: string; name: string; term: string; onCancel: () => void }) {
  const t = useT();
  const { query, setQuery, results } = useCustomerSearch(customerId);
  const [picked, setPicked] = useState<(typeof results)[number] | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm">{t("Choisissez la fiche en double : ses rendez-vous et ses notes passeront sur la fiche de")} <strong>{name}</strong>{t(", puis elle sera supprimée.")}</p>
      {picked ? (
        <div className="rounded-lg border border-accent bg-accent-soft px-3 py-2 text-sm">
          <p className="font-medium">{picked.name}</p>
          <p className="text-muted">{[picked.email, picked.phone].filter(Boolean).join(" · ")}</p>
        </div>
      ) : (
        <>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Rechercher un ${term}…`} aria-label={t("Rechercher la fiche à fusionner")} autoFocus />
          {results.length ? (
            <ul className="max-h-48 overflow-auto rounded-lg border border-border">
              {results.map((r) => (
                <li key={r.id}><button type="button" onClick={() => setPicked(r)} className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-muted"><span className="font-medium">{r.name}</span> <span className="text-muted">{[r.email, r.phone].filter(Boolean).join(" · ")}</span></button></li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>{t("Annuler")}</Button>
        <Button size="sm" disabled={!picked} loading={pending} onClick={() => start(async () => { const r = await mergeCustomers(customerId, picked!.id); if (r.ok) onCancel(); else setError(r.error ?? t("Erreur.")); })}>Fusionner</Button>
      </div>
    </div>
  );
}

/** Rattacher un rendez-vous à une autre fiche (depuis l'onglet Rendez-vous). */
export function ReassignButton({ appointmentId, customerId, term }: { appointmentId: string; customerId: string; term: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { query, setQuery, results } = useCustomerSearch(customerId);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} title={`Rattacher à un autre ${term}`} aria-label={`Rattacher à un autre ${term}`} className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
        <Link2 className="size-4" aria-hidden="true" />
      </button>
    );
  return (
    <div className="w-full space-y-2">
      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Nom, e-mail, téléphone…")} aria-label={`Rechercher un ${term}`} autoFocus />
      {results.length ? (
        <ul className="rounded-lg border border-border">
          {results.map((r) => (
            <li key={r.id}><button type="button" disabled={pending} onClick={() => start(async () => { await reassignAppointment(appointmentId, r.id); setOpen(false); })} className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-muted">{r.name} <span className="text-muted">{r.email ?? r.phone ?? ""}</span></button></li>
          ))}
        </ul>
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t("Annuler")}</Button>
    </div>
  );
}

/** Ajouter une fiche à la main. */
export function NewCustomerForm({ term, initialOpen = false }: { term: string; initialOpen?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(initialOpen);
  const [state, action, pending] = useActionState<CustomerState, FormData>(createCustomer, undefined);
  const err = state?.fieldErrors ?? {};
  if (!open) return null;
  return (
    <Card className="mb-4 w-full p-5">
      <form onSubmit={submitKeepingValues(action)} className="space-y-4" noValidate>
        <div>
          <h2 className="font-semibold">Ajouter un {term}</h2>
          <p className="text-sm text-muted">{t("Le nom suffit. L'e-mail ou le téléphone rattacheront automatiquement ses futurs rendez-vous à cette fiche.")}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Prénom" htmlFor="n-first" error={err.firstName}><Input id="n-first" name="firstName" autoFocus aria-invalid={!!err.firstName || undefined} /></Field>
          <Field label="Nom" htmlFor="n-last"><Input id="n-last" name="lastName" /></Field>
          <Field label={t("Email (facultatif)")} htmlFor="n-email" error={err.email}><Input id="n-email" name="email" type="email" aria-invalid={!!err.email || undefined} /></Field>
          <Field label={t("Téléphone (facultatif)")} htmlFor="n-phone"><Input id="n-phone" name="phone" type="tel" /></Field>
        </div>
        {state?.error && !Object.keys(err).length ? <p className="text-sm text-danger" role="alert">{state.error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => { setOpen(false); if (initialOpen) window.history.replaceState(null, "", "/app/clients"); }} disabled={pending}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending}>{t("Ajouter")}</Button>
        </div>
      </form>
    </Card>
  );
}
