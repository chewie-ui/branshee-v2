import type { Metadata } from "next";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { demoVisits } from "@/db/schema";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperadmin } from "@/server/admin";
import { REVIEW_EMAIL } from "@/lib/review-account";
import { reviewStatus } from "@/server/demo";
import { ReviewCard } from "./review-card";

export const metadata: Metadata = { title: "Démos" };
export const dynamic = "force-dynamic";

const fmt = new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
function stay(a: Date, b: Date | null) {
  const s = b ? Math.max(0, Math.round((b.getTime() - a.getTime()) / 1000)) : 0;
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
}

/** Ce que font les visiteurs des démos : regardent-ils, cliquent-ils sur « Créer mon compte », s'inscrivent-ils ? */
export default async function AdminDemos() {
  await requireSuperadmin();
  const [tot] = await db
    .select({
      n: sql<number>`count(*)::int`,
      explored: sql<number>`count(*) filter (where ${demoVisits.pageViews} >= 3)::int`,
      clicked: sql<number>`count(*) filter (where ${demoVisits.ctaClicks} > 0)::int`,
      signed: sql<number>`count(*) filter (where ${demoVisits.signedUpAt} is not null)::int`,
    })
    .from(demoVisits)
    .where(sql`${demoVisits.createdAt} > now() - interval '30 days'`);
  const rows = await db.select().from(demoVisits).orderBy(desc(demoVisits.createdAt)).limit(100);
  const review = await reviewStatus();
  const stats = [
    { label: "Démos ouvertes", value: tot?.n ?? 0, hint: "30 derniers jours" },
    { label: "Ont exploré", value: tot?.explored ?? 0, hint: "3 pages vues ou plus" },
    { label: "Ont cliqué sur « Créer mon compte »", value: tot?.clicked ?? 0, hint: "depuis la démo" },
    { label: "Inscrits", value: tot?.signed ?? 0, hint: "compte créé dans la foulée" },
  ];
  return (
    <>
      <PageHeader title="Démos" description="Chaque démo ouverte par un visiteur : ce qu'il a regardé et s'il s'est inscrit. Les robots ne sont pas comptés." />
      <ReviewCard email={REVIEW_EMAIL} ready={review.ready} seededAt={review.seededAt ? fmt.format(review.seededAt) : null} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-5">
            <p className="text-sm text-muted">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{s.value}</p>
            <p className="mt-1 text-xs text-muted">{s.hint}</p>
          </Card>
        ))}
      </div>
      <Card className="mt-6">
        <CardHeader title="Les 100 dernières" description="Une visite d'une seule page et de quelques secondes : la personne est repartie tout de suite." />
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted">
                <tr><th className="px-5 py-3 font-medium">Quand</th><th className="px-5 py-3 font-medium">D&apos;où</th><th className="px-5 py-3 font-medium">Appareil</th><th className="px-5 py-3 font-medium">Pages vues</th><th className="px-5 py-3 font-medium">Durée</th><th className="px-5 py-3 font-medium">Résultat</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-5 py-3">{fmt.format(r.createdAt)}</td>
                    <td className="px-5 py-3">{r.source === "site" ? "Bouton « Voir la démo »" : `Page ${r.source.replace("pour:", "/pour/")}`}</td>
                    <td className="px-5 py-3">{r.device === "mobile" ? "Téléphone" : "Ordinateur"}</td>
                    <td className="px-5 py-3 tabular-nums">{r.pageViews}</td>
                    <td className="whitespace-nowrap px-5 py-3 tabular-nums">{stay(r.createdAt, r.lastSeenAt)}</td>
                    <td className="px-5 py-3">{r.signedUpAt ? <span className="font-semibold text-success">Inscrit</span> : r.ctaClicks ? "A cliqué, pas inscrit" : r.pageViews >= 3 ? "A exploré" : "Reparti vite"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-5 py-10 text-center text-sm text-muted">Aucune démo ouverte depuis la mise en place de ce suivi.</p>}
      </Card>
    </>
  );
}
