import type { Metadata } from "next";
import { TrackedLinkActions, TrackedLinkForm } from "@/components/admin/tracked-links";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { storeApps } from "@/lib/app-store";
import { NETWORKS, type Network } from "@/lib/tracked-links";
import { requireSuperadmin } from "@/server/admin";
import { refreshVideoViews, trackedStats } from "@/server/tracked-links";

export const metadata: Metadata = { title: "Vidéos et liens" };

const nb = (n: number) => n.toLocaleString("fr-BE");
/** « 2,4 % » : la part qui passe à l'étape suivante ; rien tant que l'étape d'avant est vide. */
const part = (n: number, of: number | null) => (of ? `${new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 1 }).format((n / of) * 100)} %` : null);
const dayLabel = (d: string) => new Intl.DateTimeFormat("fr-BE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** Chaque vidéo de la vue à l'abonnement : vues, clics sur son lien, inscriptions, abonnés. */
export default async function AdminLinks() {
  await requireSuperadmin();
  const failed = await refreshVideoViews(10).then(() => false, () => true);
  const { links, days } = await trackedStats();
  const base = (process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
  const pages = [{ path: "/", label: "Accueil" }, { path: "/inscription", label: "Inscription" }, { path: "/tarifs", label: "Tarifs" }, ...storeApps().map(({ store }) => ({ path: `/apps/${store.slug}`, label: store.titre }))];
  return (
    <>
      <PageHeader title="Vidéos et liens" description="Un lien par vidéo ou publication : vous voyez combien de personnes la regardent, cliquent, s'inscrivent et s'abonnent." />
      <div className="space-y-6">
        {failed ? <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning" role="status">Les vues YouTube n&apos;ont pas pu être relevées à l&apos;instant. Les derniers chiffres connus sont affichés.</p> : null}
        {links.map((l) => {
          const mine = days.filter((d) => d.linkId === l.id);
          const steps = [
            { label: "Vues", value: l.views, hint: l.views === null ? (l.videoId ? "relevées dans l'heure" : l.network === "youtube" ? "lien de la chaîne" : "à saisir ci-dessous") : null },
            { label: "Clics", value: l.clicks, hint: part(l.clicks, l.views) ? `${part(l.clicks, l.views)} des vues` : null },
            { label: "Inscriptions", value: l.signups, hint: part(l.signups, l.clicks) ? `${part(l.signups, l.clicks)} des clics` : null },
            { label: "Abonnés", value: l.paying, hint: part(l.paying, l.signups) ? `${part(l.paying, l.signups)} des inscrits` : null },
          ];
          return (
            <Card key={l.id}>
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1 basis-64">
                    <h2 className="text-lg font-semibold">{l.name}</h2>
                    <p className="text-sm wrap-anywhere text-muted">{base.replace(/^https?:\/\//, "")}/v/{l.code}</p>
                  </div>
                  <Badge tone="accent">{NETWORKS[l.network as Network] ?? "Autre"}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {steps.map((s) => (
                    <div key={s.label} className="rounded-xl bg-surface-muted p-4">
                      <dt className="text-sm text-muted">{s.label}</dt>
                      <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value === null ? "—" : nb(s.value)}</dd>
                      {s.hint ? <dd className="text-sm text-muted">{s.hint}</dd> : null}
                    </div>
                  ))}
                </dl>
                <p className="text-sm text-muted">Clics : {nb(l.day1)} en 24 heures, {nb(l.day7)} en 7 jours.</p>
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-accent">Voir jour par jour</summary>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="border-b border-border text-left text-muted"><th className="py-2 pr-4 font-medium">Jour</th><th className="px-4 py-2 text-right font-medium">Vues ce jour</th><th className="px-4 py-2 text-right font-medium">Clics</th><th className="py-2 pl-4 text-right font-medium">Inscriptions</th></tr></thead>
                      <tbody className="divide-y divide-border tabular-nums">
                        {mine.map((d, i) => {
                          const before = mine.slice(i + 1).find((x) => x.views !== null)?.views ?? 0;
                          return <tr key={d.day}><td className="py-2 pr-4 whitespace-nowrap">{dayLabel(d.day)}</td><td className="px-4 py-2 text-right">{d.views === null ? "—" : nb(Math.max(0, d.views - before))}</td><td className="px-4 py-2 text-right">{nb(d.clicks)}</td><td className="py-2 pl-4 text-right">{nb(d.signups)}</td></tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
                <TrackedLinkActions id={l.id} url={`${base}/v/${l.code}`} auto={l.network === "youtube"} views={l.views} />
              </div>
            </Card>
          );
        })}
        {!links.length ? <Card><p className="p-5 text-muted">Aucun lien pour l&apos;instant. Créez le premier ci-dessous, puis placez-le sous votre vidéo.</p></Card> : null}
        <Card>
          <CardHeader title="Nouveau lien" />
          <TrackedLinkForm pages={pages} />
        </Card>
      </div>
    </>
  );
}
