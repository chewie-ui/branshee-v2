import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { and, count, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, businesses, users } from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDay } from "@/lib/time";
import { signupStage } from "@/lib/signup-stage";
import { recentSignups } from "@/server/admin-signups";
import { requireSuperadmin } from "@/server/admin";

const TZ = "Europe/Brussels";
const action = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium hover:bg-surface-muted";

export default async function AdminDashboard() {
  await requireSuperadmin();
  const now = new Date().getTime();
  const d7 = new Date(now - 7 * 86400000);
  const d30 = new Date(now - 30 * 86400000);
  const one = <T extends { n: number }[]>(p: Promise<T>) => p.then((r) => r[0]?.n ?? 0);

  const [nbUsers, newUsers, nbBusinesses, paused, appts30, online30, activeBiz, signups] = await Promise.all([
    one(db.select({ n: count() }).from(users).where(eq(users.isDemo, false))),
    one(db.select({ n: count() }).from(users).where(and(gte(users.createdAt, d7), eq(users.isDemo, false)))),
    one(db.select({ n: count() }).from(businesses).where(and(isNull(businesses.deletedAt), eq(businesses.isDemo, false)))),
    one(db.select({ n: count() }).from(businesses).where(and(isNull(businesses.deletedAt), eq(businesses.isDemo, false), isNotNull(businesses.pausedAt)))),
    one(db.select({ n: count() }).from(appointments).where(and(eq(appointments.kind, "appointment"), gte(appointments.createdAt, d30), sql`not exists (select 1 from ${businesses} b where b.id = ${appointments.businessId} and b.is_demo)`))),
    one(db.select({ n: count() }).from(appointments).where(and(eq(appointments.kind, "appointment"), gte(appointments.createdAt, d30), isNull(appointments.createdById), sql`not exists (select 1 from ${businesses} b where b.id = ${appointments.businessId} and b.is_demo)`))),
    one(db.select({ n: sql<number>`count(distinct ${appointments.businessId})::int` }).from(appointments).where(and(gte(appointments.createdAt, d30), sql`not exists (select 1 from ${businesses} b where b.id = ${appointments.businessId} and b.is_demo)`))),
    recentSignups(),
  ]);

  const stats = [
    { label: "Comptes", value: nbUsers, hint: `+${newUsers} cette semaine` },
    { label: "Établissements", value: nbBusinesses, hint: paused ? `${paused} en pause` : "Aucun en pause" },
    { label: "Établissements actifs", value: activeBiz, hint: "au moins un RDV créé en 30 jours" },
    { label: "RDV créés (30 j)", value: appts30, hint: `dont ${online30} en ligne` },
  ];

  return (
    <>
      <PageHeader title="Tableau de bord" description="Vue d'ensemble de la plateforme" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-5">
            <p className="text-sm text-muted">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{s.value.toLocaleString("fr-BE")}</p>
            <p className="mt-1 text-sm text-muted">{s.hint}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader title="Derniers inscrits" description="Où chacun s'est arrêté, et comment le contacter. Les visiteurs de la démo ne sont pas comptés." action={<Link href="/admin/utilisateurs" className="text-sm font-medium text-accent hover:text-accent-hover">Tout voir</Link>} />
        <ul className="divide-y divide-border">
          {signups.map((u) => {
            const st = signupStage(u);
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <Link href={u.businessId ? `/admin/etablissements/${u.businessId}` : `/admin/utilisateurs/${u.id}`} className="min-w-0 flex-1 basis-60 rounded-md hover:text-accent">
                  <span className="block font-medium break-words">{u.business || u.name || u.email}</span>
                  <span className="block text-sm break-words text-muted">{[u.type, u.city, u.email].filter(Boolean).join(" · ")}</span>
                </Link>
                <Badge tone={st.tone}>{st.label}</Badge>
                {st.contact ? (
                  <span className="flex gap-2">
                    {u.phone ? <a href={`tel:${u.phone.replace(/[^+\d]/g, "")}`} className={action}><Phone className="size-4" aria-hidden="true" />Appeler</a> : null}
                    <a href={`mailto:${u.email}`} className={action}><Mail className="size-4" aria-hidden="true" />Écrire</a>
                  </span>
                ) : null}
                <span className="text-sm text-muted">{formatDay(u.createdAt, TZ, "d MMM yyyy")}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
