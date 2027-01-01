import type { Metadata } from "next";
import { headers } from "next/headers";
import { desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminIps, securityEvents, sessions, users } from "@/db/schema";
import { SecurityButton } from "@/components/admin/security-buttons";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { clientIp } from "@/lib/client-ip";
import { deviceName, ipKey } from "@/lib/ip-key";
import { requireSuperadmin } from "@/server/admin";

export const metadata: Metadata = { title: "Sécurité" };
export const dynamic = "force-dynamic";

const LABEL = { login_failed: "Mot de passe raté", login_blocked: "Bloqué : trop d'essais", code_failed: "Mauvais code", admin_open: "Admin ouvert", admin_trusted: "Appareil de confiance ajouté", admin_untrusted: "Appareil de confiance retiré", admin_new_ip: "Nouvelle adresse autorisée", admin_ip_asked: "Code d'adresse demandé" } as const;
const TONE = { login_failed: "warning", login_blocked: "danger", code_failed: "warning", admin_open: "success", admin_trusted: "accent", admin_untrusted: "neutral", admin_new_ip: "accent", admin_ip_asked: "neutral" } as const;
const when = (d: Date | null) => (d ? new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d) : "jamais");

/** Qui peut entrer dans l'administration, et qui essaie. */
export default async function SecurityPage() {
  const me = await requireSuperadmin();
  const here = ipKey(clientIp(await headers()));
  const bad = sql`${securityEvents.kind} in ('login_failed','login_blocked','code_failed')`;
  const week = gt(securityEvents.createdAt, new Date(new Date().getTime() - 7 * 86400_000));
  const [[day], top, events, admins, ips, open] = await Promise.all([
    db.select({ failed: sql<number>`count(*)::int`, blocked: sql<number>`(count(*) filter (where ${securityEvents.kind} = 'login_blocked'))::int`, ips: sql<number>`count(distinct ${securityEvents.ip})::int` }).from(securityEvents).where(sql`${bad} and ${securityEvents.createdAt} > now() - interval '24 hours'`),
    db.select({ ip: securityEvents.ip, n: sql<number>`count(*)::int`, targets: sql<number>`count(distinct coalesce(${securityEvents.userId}::text, ${securityEvents.emailHint}))::int`, last: sql<string>`max(${securityEvents.createdAt})` }).from(securityEvents).where(sql`${bad} and ${week}`).groupBy(securityEvents.ip).orderBy(sql`count(*) desc`).limit(10),
    db.select({ e: securityEvents, name: users.fullName }).from(securityEvents).leftJoin(users, eq(users.id, securityEvents.userId)).orderBy(desc(securityEvents.createdAt)).limit(50),
    db.select({ id: users.id, name: users.fullName, email: users.email, tf: users.twoFactorSecret, last: users.lastLoginAt }).from(users).where(eq(users.isSuperadmin, true)),
    db.select().from(adminIps).where(eq(adminIps.userId, me.id)).orderBy(desc(adminIps.lastSeenAt)),
    db.select({ id: sessions.id, ip: sessions.ip, ua: sessions.userAgent, at: sessions.createdAt, trusted: sql<string | null>`case when ${sessions.adminTrustedUntil} > now() then ${sessions.adminTrustedUntil} end` }).from(sessions).where(sql`${sessions.userId} = ${me.id} and ${sessions.expiresAt} > now()`).orderBy(desc(sessions.createdAt)).limit(20),
  ]);
  const row = "flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm";
  return (
    <>
      <PageHeader title="Sécurité" description="Qui peut entrer dans l'administration, et qui essaie." />
      <dl className="mb-6 grid gap-3 sm:grid-cols-3">
        {([["Essais ratés (24 h)", day?.failed ?? 0], ["Dont bloqués", day?.blocked ?? 0], ["Adresses différentes", day?.ips ?? 0]] as const).map(([k, v]) => <Card key={k} className="p-4"><dt className="text-sm text-muted">{k}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></Card>)}
      </dl>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Comptes administrateurs" description="Moins il y en a, mieux c'est." />
          <ul className="divide-y divide-border">{admins.map((a) => (
            <li key={a.id} className={row}><span className="min-w-0 flex-1"><span className="font-medium">{a.name}</span>{a.id === me.id ? " (vous)" : ""}<span className="block break-all text-muted">{a.email} · vu {when(a.last)}</span></span><Badge tone={a.tf ? "success" : "warning"}>{a.tf ? "A2F active" : "Sans A2F"}</Badge>{a.id === me.id ? null : <SecurityButton kind="admin" id={a.id} label="Retirer l'accès admin" confirm={`Retirer l'accès admin de ${a.name} ? Son compte normal reste.`} />}</li>
          ))}</ul>
        </Card>
        <Card>
          <CardHeader title="Adresses autorisées" description="Ailleurs, un code est envoyé par e-mail avant d'ouvrir l'administration." />
          <ul className="divide-y divide-border">{ips.map((i) => <li key={i.id} className={row}><span className="min-w-0 flex-1"><span className="font-medium break-all">{i.ipKey}</span><span className="block text-muted">{i.device ?? "Appareil inconnu"} · vue {when(i.lastSeenAt)}</span></span>{i.ipKey === here ? <Badge tone="success">Ici</Badge> : null}<SecurityButton kind="ip" id={i.id} label="Retirer" /></li>)}</ul>
        </Card>
        <Card>
          <CardHeader title="Vos appareils connectés" description="Sur un appareil de confiance, le code de votre téléphone n’est demandé que tous les 30 jours." action={open.length > 1 ? <SecurityButton kind="sessions" id="all" label="Déconnecter les autres" /> : undefined} />
          <ul className="divide-y divide-border">{open.map((s) => <li key={s.id} className={row}><span className="min-w-0 flex-1"><span className="font-medium">{deviceName(s.ua) ?? "Appareil inconnu"}</span><span className="block break-all text-muted">{s.ip ?? "—"} · depuis {when(s.at)}</span></span>{s.trusted ? <><Badge tone="accent">De confiance jusqu&apos;au {when(new Date(s.trusted))}</Badge><SecurityButton kind="trust" id={s.id} label="Ne plus faire confiance" /></> : null}</li>)}</ul>
        </Card>
        {top.length ? <Card>
          <CardHeader title="Qui essaie le plus (7 jours)" />
          <ul className="divide-y divide-border">{top.map((x) => <li key={x.ip ?? "?"} className={row}><span className="min-w-0 flex-1 font-medium break-all">{x.ip ?? "Adresse inconnue"}</span><span className="text-muted">{x.targets} compte{x.targets > 1 ? "s" : ""} visé{x.targets > 1 ? "s" : ""} · {when(new Date(x.last))}</span><b className="tabular-nums">{x.n} essai{x.n > 1 ? "s" : ""}</b></li>)}</ul>
        </Card> : null}
        <Card>
          <CardHeader title="Derniers événements" description="Gardés 3 mois. Aucun mot de passe n'est enregistré." />
          {events.length ? <ul className="divide-y divide-border">{events.map(({ e, name }) => <li key={e.id} className={row}><span className="w-28 shrink-0 text-muted tabular-nums">{when(e.createdAt)}</span><Badge tone={TONE[e.kind]}>{LABEL[e.kind]}</Badge><span className="min-w-0 flex-1 break-all">{name ?? e.emailHint ?? "—"}</span><span className="break-all text-muted">{[e.ip, e.device].filter(Boolean).join(" · ")}</span></li>)}</ul> : <p className="px-5 py-4 text-sm text-muted">Aucun élément pour l&apos;instant.</p>}
        </Card>
      </div>
    </>
  );
}
