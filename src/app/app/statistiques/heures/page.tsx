import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Bars } from "@/components/stats/bars";
import { Empty, Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { cn } from "@/lib/cn";
import { fmtValue } from "@/lib/stats";
import { intlLocale } from "@/lib/i18n/app";
import { timeIn } from "@/lib/timeclock";
import { appMetadata, appT } from "@/server/app-locale";
import { projectRights } from "@/server/projects";
import { hoursStats, hoursUse, statsPage } from "@/server/stats";
import { tzOf } from "@/server/timeclock";

export const generateMetadata = appMetadata("Heures de travail");

const SHOWN_DAYS = 60;

export default async function HoursStatsPage({ searchParams }: { searchParams: Promise<{ p?: string; qui?: string }> }) {
  const t = await appT();
  const { ctx, range, sections } = await statsPage("heures", searchParams);
  const s = await hoursStats(ctx, range, (await searchParams).qui);
  const { person } = s;
  const alone = s.team.length <= 1;
  // Le temps des projets des autres : seulement pour qui gère les projets.
  const use = sections.has("temps") && (projectRights(ctx).manage || person?.id === ctx.member.id) ? await hoursUse(ctx, range, person?.id ?? null) : null;
  const loc = intlLocale(t.locale), tz = tzOf(ctx);
  const min = (v: number) => fmtValue(v, "min", loc);
  const signed = (v: number) => (v ? `${v > 0 ? "+" : "−"}${min(Math.abs(v))}` : min(0));
  const day = (d: string) => new Intl.DateTimeFormat(loc, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
  const weekday = (i: number, o: "short" | "long") => new Intl.DateTimeFormat(loc, { timeZone: "UTC", weekday: o }).format(new Date(Date.UTC(2026, 0, 5 + i, 12)));
  const at = (id?: string) => `/app/statistiques/heures?p=${range.id}${id ? `&qui=${id}` : ""}`;
  const planned = s.plannedSeries.some((v) => v > 0);
  const series = [{ name: t("Travaillées"), values: s.metric.series }, ...(planned ? [{ name: t("Prévues au planning"), values: s.plannedSeries }] : [])];
  const chip = (on: boolean) => cn("inline-flex h-11 items-center rounded-full border px-4 text-base font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent text-accent-foreground" : "border-border bg-surface hover:border-accent/60 hover:bg-surface-muted");
  const cell = "px-3 py-3 text-right tabular-nums whitespace-nowrap";
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Heures de travail" description="Les heures pointées, pauses déduites : pour toute l'entreprise ou par personne." action={<PeriodPicker value={range.id} extra={person && !alone ? `&qui=${person.id}` : ""} />} />
      {alone ? null : (
        <nav aria-label={t("Choisir une personne")} className="flex flex-wrap gap-2">
          <Link href={at()} scroll={false} aria-current={person ? undefined : "true"} className={chip(!person)}>{t("Toute l'équipe")}</Link>
          {s.team.map((m) => <Link key={m.id} href={at(m.id)} scroll={false} aria-current={person?.id === m.id ? "true" : undefined} className={chip(person?.id === m.id)}>{m.name}</Link>)}
        </nav>
      )}
      {s.live.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={t("Au travail en ce moment")}>
          {s.live.map((l) => (
            <li key={l.memberId} className="flex items-center gap-4 rounded-xl border border-accent/40 bg-surface p-4">
              <span className="relative flex size-3 shrink-0" aria-hidden="true">{l.onBreak ? null : <span className="absolute inset-0 rounded-full bg-accent opacity-60 motion-safe:animate-ping" />}<span className={cn("relative size-3 rounded-full", l.onBreak ? "bg-muted" : "bg-accent")} /></span>
              <span className="min-w-0 flex-1"><span className="block text-lg font-semibold break-words">{s.names[l.memberId]}</span><span className="block text-base text-muted">{t(l.onBreak ? "En pause, arrivée à {h}" : "Au travail depuis {h}", { h: timeIn(tz, l.since) })}</span></span>
              <span className="text-xl font-bold tabular-nums">{min(l.worked)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {s.forgotten ? (
        <Link href="/app/planning/pointage" className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 text-base transition-colors duration-150 hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-accent">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
          <span>{t(s.forgotten > 1 ? "{n} pointages n'ont pas d'heure de départ : ils ne sont pas comptés. Corrigez-les dans Pointage." : "Un pointage n'a pas d'heure de départ : il n'est pas compté. Corrigez-le dans Pointage.", { n: s.forgotten })}</span>
        </Link>
      ) : null}
      {!s.days && !s.metric.prev ? <Empty t={t} title="Aucune heure pointée sur cette période" text="Pointez votre arrivée et votre départ : vos heures s'afficheront ici." href="/app/planning/pointage" cta="Ouvrir le pointage" /> : (
        <>
          <Tiles>
            <Tile t={t} label="Aujourd'hui" value={s.today} unit="min" />
            <Tile t={t} label="Cette semaine" value={s.week} unit="min" />
            <Tile t={t} label="Sur la période" value={s.metric.cur} prev={s.metric.prev} unit="min" />
            <Tile t={t} label="Moyenne par journée" value={s.days ? s.worked / s.days : null} unit="min" note={t(s.days > 1 ? "{n} journées pointées" : "{n} journée pointée", { n: s.days })} />
          </Tiles>
          <Panel title={t("Heures travaillées")} note={s.gap === null ? undefined : t("{e} par rapport au planning ({v} prévues jusqu'à hier).", { e: signed(s.gap), v: min(s.planned) })}>
            <Bars title={t("Heures travaillées")} {...axis(range, t)} unit="min" series={series} />
          </Panel>
          {!person && s.people.length ? (
            <Panel title={t("Par personne")} note={t("Touchez un nom pour voir ses journées.")}>
              <ul className="space-y-3 md:hidden">
                {s.people.map((p) => (
                  <li key={p.id}><Link href={at(p.id)} className="block rounded-lg border border-border p-4 transition-colors duration-150 hover:bg-surface-muted">
                    <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 text-lg font-semibold break-words">{s.names[p.id]}</span><span className="shrink-0 text-lg font-bold tabular-nums">{min(p.worked)}</span></span>
                    <span className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-base text-muted [&>span:nth-child(even)]:text-right [&>span:nth-child(even)]:tabular-nums">
                      <span>{t("Journées")}</span><span>{p.days}</span><span>{t("Moyenne")}</span><span>{min(p.worked / p.days)}</span><span>{t("Pauses")}</span><span>{min(p.pause)}</span>
                      {planned ? <><span>{t("Écart avec le planning")}</span><span>{p.gap === null ? "–" : signed(p.gap)}</span></> : null}
                    </span>
                  </Link></li>
                ))}
              </ul>
              <table className="w-full text-base max-md:hidden">
                <thead><tr className="border-b border-border text-sm text-muted">{["Personne", "Heures", "Part du total", "Journées", "Moyenne", "Pauses", ...(planned ? ["Écart avec le planning"] : [])].map((h, i) => <th key={h} scope="col" className={cn("px-3 pb-2 font-medium", i ? "text-right" : "pl-0 text-left")}>{t(h)}</th>)}</tr></thead>
                <tbody>
                  {s.people.map((p) => (
                    <tr key={p.id} className="border-b border-border transition-colors duration-150 last:border-0 hover:bg-surface-muted">
                      <th scope="row" className="py-1 text-left font-semibold"><Link href={at(p.id)} className="inline-flex min-h-11 items-center break-words hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">{s.names[p.id]}</Link></th>
                      <td className={cn(cell, "font-semibold")}>{min(p.worked)}</td><td className={cell}>{fmtValue(s.worked ? (p.worked / s.worked) * 100 : 0, "pct", loc)}</td><td className={cell}>{p.days}</td><td className={cell}>{min(p.worked / p.days)}</td><td className={cell}>{min(p.pause)}</td>
                      {planned ? <td className={cell}>{p.gap === null ? "–" : signed(p.gap)}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : null}
          <div className="gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
            {s.worked ? <Panel title={t("Par jour de la semaine")}><Bars title={t("Par jour de la semaine")} labels={s.weekdays.map((_, i) => weekday(i, "short"))} names={s.weekdays.map((_, i) => weekday(i, "long"))} unit="min" series={[{ name: t("Travaillées"), values: s.weekdays }]} /></Panel> : null}
            {use ? <Ranking t={t} title="Temps par projet" note={t("Le temps noté au chrono ou à la main.")} unit="min" rows={use.projects.map((p) => ({ ...p, href: `/app/projets/${p.id}` }))} /> : null}
            {use ? <Ranking t={t} title="Temps par client" note={t("Grâce au client choisi dans chaque projet.")} unit="min" rows={use.clients} /> : null}
          </div>
          {person && s.rows.length ? (
            <Panel title={t("Jour par jour")} note={s.rows.length > SHOWN_DAYS ? t("Les {n} dernières journées pointées.", { n: SHOWN_DAYS }) : undefined}>
              <table className="w-full text-base">
                <thead><tr className="border-b border-border text-sm text-muted">{["Jour", "Arrivée", "Départ", "Pauses", "Heures"].map((h, i) => <th key={h} scope="col" className={cn("pb-2 font-medium sm:px-3", i ? "text-right" : "pl-0! text-left", i === 3 && "max-sm:hidden")}>{t(h)}</th>)}</tr></thead>
                <tbody>
                  {s.rows.slice(0, SHOWN_DAYS).map((d) => (
                    <tr key={d.day} className="border-b border-border last:border-0">
                      <th scope="row" className="py-3 text-left font-medium first-letter:uppercase">{day(d.day)}</th>
                      <td className={cn(cell, "max-sm:px-1")}>{timeIn(tz, d.in)}</td><td className={cn(cell, "max-sm:px-1")}>{d.out ? timeIn(tz, d.out) : t("En cours")}</td><td className={cn(cell, "max-sm:hidden")}>{d.pause ? min(d.pause) : "–"}</td><td className={cn(cell, "font-semibold max-sm:pr-0 max-sm:pl-1")}>{min(d.worked)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
