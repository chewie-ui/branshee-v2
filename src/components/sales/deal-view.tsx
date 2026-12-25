"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FilePen, Mail, Pencil, Phone, ThumbsDown, Trash2, UserRound } from "lucide-react";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { ACTIVITY_KINDS, OPEN_STAGES, dealName, isOpen, type ActivityKind } from "@/lib/sales";
import { addActivity, deleteDeal, linkDealCustomer, moveDeal, quoteFromDeal, saveDeal } from "@/server/actions/sales";
import type { DealView as Deal, dealDetailFor } from "@/server/sales";
import { DealForm, dealFields } from "@/components/sales/deal-form";
import { FollowUpPicker, LostDialog, dayText, eur } from "@/components/sales/deal-parts";

type Res = { ok: boolean; message?: string; error?: string; url?: string };
type Detail = NonNullable<Awaited<ReturnType<typeof dealDetailFor>>>;
const DOC_STATUS: Record<string, string> = { draft: "Brouillon", sent: "Envoyé", paid: "Payée", accepted: "Accepté", refused: "Refusé", cancelled: "Annulée", expired: "Expiré" };
const ACTION = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border-strong px-5 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 max-sm:grow";

/** La page d'une personne intéressée : la joindre, dire où l'on en est, prévoir la relance, noter ce qui s'est dit. */
export function DealPage({ deal, detail, team, me, today, timezone, canManage, canQuote }: { deal: Deal; detail: Detail; team: { id: string; name: string }[]; me: string; today: string; timezone: string; canManage: boolean; canQuote: boolean }) {
  const t = useT();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [ask, setAsk] = useState<"lost" | "delete" | null>(null);
  const [kind, setKind] = useState<Exclude<ActivityKind, "stage">>("call");
  const [body, setBody] = useState("");
  // Tant que rien n'est saisi, on montre ce qui est enregistré.
  const [typed, setWhat] = useState<string | null>(null);
  const what = typed ?? deal.nextAction ?? "";
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const name = dealName(deal), open = isOpen(deal.stage);
  const run = (fn: () => Promise<Res>, then?: (r: Res) => void) => start(async () => {
    setMsg(null);
    const r = await fn().catch((): Res => ({ ok: false, error: "Pas de connexion. Réessayez." }));
    setAsk(null);
    if (r.ok) setWhat(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? "Action impossible." });
    if (then) then(r); else setMsg({ ok: true, text: r.message ?? "Enregistré." });
    router.refresh();
  });
  const follow = (nextActionDate: string, nextAction: string) => run(() => saveDeal({ ...dealFields(deal), nextActionDate, nextAction: nextActionDate ? nextAction : "" }));
  const when = (iso: string) => new Intl.DateTimeFormat(t.locale === "en" ? "en-GB" : "fr-BE", { timeZone: timezone, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  if (edit) return <><h1 className="mb-6 text-2xl font-semibold break-words">{name}</h1><DealForm deal={deal} team={team} me={me} today={today} onDone={() => setEdit(false)} /></>;

  return (
    <div className="space-y-4">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-2xl font-semibold break-words">{name}</h1>
          {deal.contactName && deal.contactName !== name ? <p className="mt-1 text-lg break-words text-muted">{deal.contactName}</p> : null}
          {deal.title !== name ? <p className="mt-1 text-lg break-words text-muted">{deal.title}</p> : null}
        </div>
        {deal.valueCents ? <p className="text-3xl font-bold tracking-tight tabular-nums">{eur(deal.valueCents)}</p> : null}
      </div>
      {msg ? <p className={cn("rounded-2xl px-5 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      <div className="flex flex-wrap gap-3">
        {deal.phone ? <a href={`tel:${deal.phone.replace(/[^+0-9]/g, "")}`} className={ACTION}><Phone className="size-5" aria-hidden="true" />{deal.phone}</a> : null}
        {deal.email ? <a href={`mailto:${deal.email}`} className={ACTION}><Mail className="size-5" aria-hidden="true" />{t("Écrire un e-mail")}</a> : null}
        {canManage && canQuote ? <button type="button" disabled={pending} className={ACTION} onClick={() => run(() => quoteFromDeal(deal.id), (r) => r.url && router.push(r.url))}><FilePen className="size-5" aria-hidden="true" />{t("Faire un devis")}</button> : null}
        {deal.customerId ? <Link href={`/app/clients/${deal.customerId}`} className={ACTION}><UserRound className="size-5" aria-hidden="true" />{t("Voir la fiche client")}</Link>
          : canManage ? <button type="button" disabled={pending} className={ACTION} onClick={() => run(() => linkDealCustomer(deal.id))}><UserRound className="size-5" aria-hidden="true" />{t("Créer la fiche client")}</button> : null}
        {canManage ? <button type="button" className={ACTION} onClick={() => { setMsg(null); setEdit(true); }}><Pencil className="size-5" aria-hidden="true" />{t("Modifier")}</button> : null}
      </div>

      <Card className="space-y-4 p-5">
        <h2 className="text-lg font-semibold">{t("Où en êtes-vous ?")}</h2>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label={t("Où en êtes-vous ?")}>
          {OPEN_STAGES.map((s) => <button key={s.id} type="button" disabled={!canManage || pending} aria-pressed={deal.stage === s.id} onClick={() => run(() => moveDeal(deal.id, s.id))} className={cn("min-h-14 rounded-2xl border-2 px-3 text-base font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed", deal.stage === s.id ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border enabled:hover:border-border-strong enabled:hover:bg-surface-muted")}>{t(s.label)}</button>)}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={!canManage || pending} aria-pressed={deal.stage === "won"} onClick={() => run(() => moveDeal(deal.id, "won"))} className={cn("flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 text-base font-semibold text-success transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed", deal.stage === "won" ? "border-success bg-success-soft" : "border-border enabled:hover:border-success enabled:hover:bg-success-soft")}><Check className="size-5" aria-hidden="true" />{t("A dit oui")}</button>
          <button type="button" disabled={!canManage || pending} aria-pressed={deal.stage === "lost"} onClick={() => deal.stage !== "lost" && setAsk("lost")} className={cn("flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 text-base font-semibold text-danger transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed", deal.stage === "lost" ? "border-danger bg-danger-soft" : "border-border enabled:hover:border-danger enabled:hover:bg-danger-soft")}><ThumbsDown className="size-5" aria-hidden="true" />{t("A dit non")}</button>
        </div>
        {deal.stage === "lost" && deal.lostReason ? <p className="text-base text-muted">{t("Raison : {raison}", { raison: deal.lostReason })}</p> : null}
      </Card>

      {open ? (
        <Card className="space-y-4 p-5">
          <div><h2 className="text-lg font-semibold">{t("Quand la relancer ?")}</h2>{deal.nextActionDate ? <p className={cn("text-base", deal.nextActionDate < today ? "text-danger" : "text-muted")}>{dayText(deal.nextActionDate, t.locale)}</p> : null}</div>
          <FollowUpPicker id="d-next" today={today} value={deal.nextActionDate ?? ""} disabled={!canManage || pending} onPick={(d) => follow(d, what)} />
          {deal.nextActionDate && canManage ? (
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); follow(deal.nextActionDate!, what); }}>
              <Input aria-label={t("Que faire ce jour-là ? (facultatif)")} value={what} onChange={(e) => setWhat(e.target.value)} maxLength={200} placeholder={t("Que faire ce jour-là ? (facultatif)")} className="h-11 min-w-0 flex-1 basis-56" />
              {what.trim() !== (deal.nextAction ?? "") ? <Button type="submit" loading={pending} className="h-11">{t("Enregistrer")}</Button> : null}
            </form>
          ) : null}
        </Card>
      ) : null}

      {detail.documents.length ? (
        <Card>
          <h2 className="px-5 pt-5 pb-2 text-lg font-semibold">{t("Devis et factures")}</h2>
          <ul className="divide-y divide-border">
            {detail.documents.map((d) => <li key={d.id}><Link href={`/app/factures/${d.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 px-5 py-2 text-base transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"><span className="min-w-0 flex-1 font-medium">{t(d.docType === "quote" ? "Devis" : d.docType === "credit" ? "Note de crédit" : "Facture")} {d.number ?? ""}</span><span className="text-muted">{t(DOC_STATUS[d.status] ?? d.status)}</span><span className="font-semibold tabular-nums">{eur(d.ttcCents)}</span></Link></li>)}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-4 p-5">
        <h2 className="text-lg font-semibold">{t("Ce qui s'est dit")}</h2>
        {canManage ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => addActivity({ dealId: deal.id, kind, body }), () => setBody("")); }}>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("Type d'échange")}>
              {(["call", "email", "meeting", "note"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150", kind === k ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted")}>{t(ACTIVITY_KINDS[k])}</button>)}
            </div>
            <Textarea aria-label={t("Compte rendu")} rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder={t("Notez ici ce que vous avez convenu.")} />
            <Button type="submit" disabled={!body.trim()} loading={pending} className="h-11">{t("Ajouter")}</Button>
          </form>
        ) : null}
        <ol className="divide-y divide-border">
          {detail.activities.map((a) => <li key={a.id} className="py-3"><p className="text-sm text-muted">{t(ACTIVITY_KINDS[a.kind as ActivityKind] ?? a.kind)}, {when(a.createdAt)}{a.by ? `, ${a.by}` : ""}</p><p className={cn("text-base break-words whitespace-pre-line", a.kind === "stage" && "text-muted")}>{a.body}</p></li>)}
        </ol>
      </Card>

      {canManage ? <Button variant="ghost" className="text-danger" disabled={pending} icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setAsk("delete")}>{t("Supprimer cette personne")}</Button> : null}
      <LostDialog deal={ask === "lost" ? deal : null} pending={pending} onCancel={() => setAsk(null)} onConfirm={(reason) => run(() => moveDeal(deal.id, "lost", reason))} />
      <ConfirmDialog open={ask === "delete"} title={t("Supprimer {nom} ?", { nom: name })} confirmLabel={t("Supprimer")} danger loading={pending} onCancel={() => setAsk(null)} onConfirm={() => run(() => deleteDeal(deal.id), () => router.push("/app/ventes"))}>{t("Ses notes et ses relances sont effacées définitivement. Une fiche client ou un devis déjà créés restent.")}</ConfirmDialog>
    </div>
  );
}
