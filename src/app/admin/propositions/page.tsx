import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ProspectPageActions, ProspectPageForm, type ProspectFormValues } from "@/components/admin/prospect-page-form";
import { formatDay } from "@/lib/time";
import { KINDS, type FeatureKey, type Kind } from "@/lib/prospect-pages";
import { requireSuperadmin } from "@/server/admin";
import { listProspectPages, prospectPageById } from "@/server/prospect-pages";

export const metadata: Metadata = { title: "Propositions" };
const TZ = "Europe/Brussels";

/** Pages personnalisées pour les prospects : aperçu de leur page Skydev + essai gratuit d'un mois. */
export default async function AdminProspectPages({ searchParams }: { searchParams: Promise<{ modifier?: string; archives?: string }> }) {
  await requireSuperadmin();
  const sp = await searchParams;
  const archived = sp.archives === "1";
  const [pages, editing] = await Promise.all([listProspectPages(archived), sp.modifier ? prospectPageById(sp.modifier) : null]);
  const base = "https://skydev.be";
  const when = (d: Date | null) => (d ? formatDay(d, TZ, "d MMM 'à' HH:mm") : null);
  const initial: ProspectFormValues | undefined = editing
    ? { id: editing.id, businessName: editing.businessName, kind: editing.kind as Kind, sector: editing.sector ?? "", city: editing.city ?? "", contactName: editing.contactName ?? "", accent: editing.accent, photoUrl: editing.photoUrl ?? "", message: editing.message ?? "", items: editing.items.map((i) => ({ name: i.name, detail: i.detail ?? "", price: i.price ?? "" })), features: editing.features as FeatureKey[] }
    : undefined;

  return (
    <>
      <PageHeader title="Propositions" description="Une page personnelle par prospect (son nom, ses prestations, sa couleur) avec l'essai gratuit d'un mois. Vous voyez quand il l'ouvre et s'il clique." />
      <div className="space-y-6">
        <Card>
          <CardHeader title={editing ? `Modifier : ${editing.businessName}` : "Nouvelle proposition"} description={editing ? "Le lien reste le même." : "Choisissez un métier, mettez le nom et leurs vrais prix si vous les avez, créez : le lien est prêt à envoyer."} action={editing ? <Link href="/admin/propositions" className="text-sm font-medium text-accent hover:underline">Annuler</Link> : undefined} />
          <ProspectPageForm key={editing?.id ?? "new"} initial={initial} />
        </Card>

        <Card>
          <CardHeader
            title={archived ? "Archivées" : "Envoyées"}
            description={archived ? "Le lien de ces pages ne fonctionne plus." : "Relancez ceux qui ont ouvert la page sans cliquer sur l'essai."}
            action={<Link href={archived ? "/admin/propositions" : "/admin/propositions?archives=1"} className="text-sm font-medium text-accent hover:underline">{archived ? "Voir les actives" : "Voir les archivées"}</Link>}
          />
          {!pages.length ? (
            <p className="px-5 pb-5 text-sm text-muted">{archived ? "Aucune page archivée." : "Aucune proposition pour l'instant. Créez la première juste au-dessus."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {pages.map((p) => {
                const url = `${base}/pour/${p.slug}`;
                const status = p.ctaClicks ? { tone: "success" as const, text: `A cliqué sur l'essai (${when(p.firstCtaAt)})` } : p.demoOpens ? { tone: "success" as const, text: `A ouvert sa démo ${p.demoOpens} fois (première le ${when(p.firstDemoAt)})` } : p.views ? { tone: "warning" as const, text: `Ouverte ${p.views} fois · dernière le ${when(p.lastViewAt)}` } : { tone: "neutral" as const, text: "Pas encore ouverte" };
                return (
                  <li key={p.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="size-3 shrink-0 rounded-full" style={{ background: p.accent }} aria-hidden="true" />
                        <span className="font-medium">{p.businessName}</span>
                        {p.selfMade ? <Badge tone="accent">Créée par le visiteur</Badge> : null}
                        {p.wish ? <span className="basis-full text-sm text-muted">A écrit : « {p.wish} »</span> : null}
                        <span className="text-xs text-muted">{[p.sector, p.city, KINDS[p.kind as Kind]].filter(Boolean).join(" · ")}</span>
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <Badge tone={status.tone}>{status.text}</Badge>
                        <span>créée le {formatDay(p.createdAt, TZ, "d MMM")}</span>
                        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">/pour/{p.slug}<ExternalLink className="size-3" aria-hidden="true" /></a>
                        {!archived ? <Link href={`/admin/propositions?modifier=${p.id}`} className="font-medium text-accent hover:underline">Modifier</Link> : null}
                      </p>
                    </div>
                    <ProspectPageActions id={p.id} url={url} businessName={p.businessName} contactName={p.contactName} kind={p.kind as Kind} archived={archived} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
