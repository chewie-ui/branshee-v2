import type { Metadata } from "next";
import { Download, FileText } from "lucide-react";
import { EmptyCard, ListCard, PILL } from "@/components/client/client-ui";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { decrypt } from "@/lib/field-crypto";
import { formatDay } from "@/lib/time";
import { listMyInvoices, listMyShares, markSharesSeen, requireClient } from "@/server/client-account";

export const metadata: Metadata = { title: "Documents et factures" };
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const day = (iso: string) => formatDay(new Date(`${iso}T12:00:00Z`), "Europe/Brussels", "d MMMM yyyy");
const safe = (v: string | null) => { try { return decrypt(v) ?? ""; } catch { return ""; } };

/** Tout ce que les professionnels ont envoyé : notes, fichiers, factures. */
export default async function MyDocuments() {
  const user = await requireClient("/espace-client/documents");
  const [rows, invoices] = await Promise.all([listMyShares(user.id), listMyInvoices(user.id)]);
  // Les notes sont lues en ouvrant la page ; les fichiers, en les téléchargeant.
  await markSharesSeen(rows.filter((r) => r.s.kind === "note" && !r.s.seenAt).map((r) => r.s.id));
  return (
    <div className="space-y-6">
      <PageHeader title="Documents et factures" />
      {!rows.length && !invoices.length ? <EmptyCard icon={FileText} title="Aucun document pour le moment" text="Les factures, les consignes et les fichiers envoyés par vos professionnels apparaîtront ici." /> : null}
      {rows.length ? (
        <ListCard title="Partagés avec vous">
          {rows.map(({ s, business }) => (
            <li key={s.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <Avatar name={business.name} src={business.photoUrl} size="lg" className="self-start" />
              <span className="min-w-0 flex-1 basis-48">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base font-semibold"><span className="min-w-0 break-words">{s.title || (s.kind === "note" ? "Note" : s.fileName)}</span>{s.seenAt ? null : <Badge tone="accent">Nouveau</Badge>}</span>
                <span className="block text-base break-words text-muted">{business.name}, le {formatDay(s.createdAt, business.timezone, "d MMMM yyyy")}</span>
                {s.kind === "note" ? <span className="mt-2 block text-base break-words whitespace-pre-line">{safe(s.bodyEnc)}</span> : null}
              </span>
              {s.kind === "file" ? <a href={`/espace-client/documents/${s.id}`} className={`${PILL} max-sm:w-full`} aria-label={`Télécharger ${s.fileName ?? "le fichier"}`}><Download className="size-5" aria-hidden="true" />Télécharger</a> : null}
            </li>
          ))}
        </ListCard>
      ) : null}
      {invoices.length ? (
        <ListCard id="factures" title="Factures">
          {invoices.map((d) => {
            const credit = d.docType === "credit";
            const st = credit ? { label: "Note de crédit", tone: "neutral" as const } : d.status === "paid" ? { label: "Payée", tone: "success" as const } : d.status === "cancelled" ? { label: "Annulée", tone: "neutral" as const } : { label: "À payer", tone: "warning" as const };
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Avatar name={d.business.name} src={d.business.photoUrl} size="lg" />
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-base font-semibold break-words">{d.business.name}</span>
                  <span className="block text-base break-words text-muted">{!credit && d.status === "sent" && d.dueDate ? `À payer avant le ${day(d.dueDate)}` : `${credit ? "Note de crédit" : "Facture"} ${d.number}, ${day(d.issueDate)}`}</span>
                </span>
                <Badge tone={st.tone}>{st.label}</Badge>
                <span className="text-lg font-bold tabular-nums">{credit ? "−" : ""}{eur(d.ttcCents)}</span>
                <a href={`/espace-client/factures/${d.id}`} className={`${PILL} max-sm:w-full`} aria-label={`Télécharger ${credit ? "la note de crédit" : "la facture"} ${d.number}`}><Download className="size-5" aria-hidden="true" />Télécharger</a>
              </li>
            );
          })}
        </ListCard>
      ) : null}
    </div>
  );
}
