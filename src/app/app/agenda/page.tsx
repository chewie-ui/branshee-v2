import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { Ban, ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import { addDays, addMonths, format } from "date-fns";
import { and, asc, eq, gte, lt, lte, max, min } from "drizzle-orm";
import { db } from "@/db";
import { appointments, members, scheduleExceptions, weeklyHours } from "@/db/schema";
import { DayClickLayer } from "@/components/agenda/grid-click";
import { LinkGlow, RememberView, SwipePages, WeekScroll } from "@/components/agenda/agenda-touch";
import { LateButton } from "@/components/agenda/late-button";
import { FreeSlotsButton } from "@/components/agenda/free-slots-button";
import { lateOf } from "@/lib/late";
import { DateJump } from "@/components/agenda/date-jump";
import { EventLink } from "@/components/agenda/event-hover";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { dayBounds, formatDay, formatTime, minutesOfDay, monthGridBounds, parseIsoDay, weekBounds, zoned } from "@/lib/time";
import { listAppointments, type AgendaItem } from "@/server/appointments";
import { requireContext } from "@/server/context";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Agenda");

const DEFAULT_START = 8;
const DEFAULT_END = 19;

type SearchParams = Promise<{ semaine?: string; membre?: string; vue?: string; densite?: string }>;

/** Congé ou fermeture (Horaires › Congés et fermetures) : grisé dans l'agenda. */
type DayOff = { memberId: string | null; date: string; isClosed: boolean; hours: { start: string; end: string }[]; reason: string | null };
const offLabel = (o: DayOff) => o.reason?.trim() || (o.memberId ? "Congé" : "Fermé");
const HATCH = "repeating-linear-gradient(135deg, color-mix(in srgb, var(--surface-muted) 92%, transparent), color-mix(in srgb, var(--surface-muted) 92%, transparent) 6px, color-mix(in srgb, var(--border) 85%, transparent) 6px, color-mix(in srgb, var(--border) 85%, transparent) 12px)";

const itemColor = (a: AgendaItem) => (a.kind === "block" ? "#a1a1aa" : (a.color ?? "#4f46e5"));

export default async function AgendaPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await appT();
  const ctx = await requireContext("appointments.view");
  const tz = ctx.business.timezone;
  const params = await searchParams;
  // Téléphone : un jour à la fois au départ, puis la dernière vue choisie. Ordinateur et tablette : la semaine, comme toujours.
  const phone = /iPhone|iPod|Android.*Mobile|Windows Phone/i.test((await headers()).get("user-agent") ?? "");
  const asked = params.vue ?? (phone ? ((await cookies()).get("agenda-vue")?.value ?? "jour") : "semaine");
  const view = asked === "mois" ? "month" : asked === "jour" ? "day" : "week";
  const compact = params.densite === "compacte";
  const HOUR_PX = view === "day" ? 84 : compact ? 36 : 56;
  const ref = parseIsoDay(params.semaine) ?? new Date();
  const canManage = ctx.can("appointments.manage");

  const team = await db
    .select({ id: members.id, name: members.displayName, color: members.calendarColor })
    .from(members)
    .where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isBookable, true)))
    .orderBy(asc(members.createdAt));
  const memberFilter = team.some((m) => m.id === params.membre) ? params.membre : undefined;

  const range: { start: Date; end: Date; monthStart?: Date } = view === "month" ? monthGridBounds(ref, tz) : view === "day" ? dayBounds(ref, tz) : weekBounds(ref, tz);
  const monthStart = range.monthStart ?? ref;
  const items = await listAppointments(ctx.business.id, range.start, range.end, { memberId: memberFilter });
  // Grille de la semaine : au moins les heures d'ouverture (communes et de chaque membre), pour pouvoir y créer un RDV.
  const [open] = await db.select({ first: min(weeklyHours.startTime), last: max(weeklyHours.endTime) }).from(weeklyHours).where(eq(weeklyHours.businessId, ctx.business.id));
  const toHour = (t: string | null, up: boolean) => (t ? (up ? Math.ceil((Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) / 60) : Number(t.slice(0, 2))) : null);
  const openRange = { start: toHour(open?.first ?? null, false), end: open?.last && open.last >= "23:59" ? 24 : toHour(open?.last ?? null, true) };
  const dayKey = (d: Date) => format(zoned(d, tz), "yyyy-MM-dd");
  const todayKey = dayKey(new Date());
  // Congés et fermetures de la période (de l'établissement, et du membre affiché).
  const offs: DayOff[] = (
    await db
      .select({ memberId: scheduleExceptions.memberId, date: scheduleExceptions.date, isClosed: scheduleExceptions.isClosed, hours: scheduleExceptions.hours, reason: scheduleExceptions.reason })
      .from(scheduleExceptions)
      .where(and(eq(scheduleExceptions.businessId, ctx.business.id), gte(scheduleExceptions.date, dayKey(range.start)), lte(scheduleExceptions.date, dayKey(addDays(range.end, -1)))))
  ).filter((o) => !o.memberId || (memberFilter ? o.memberId === memberFilter : team.some((m) => m.id === o.memberId)));

  const qs = (patch: { semaine?: Date; membre?: string | null; vue?: string; densite?: string }) => {
    const p = new URLSearchParams();
    p.set("semaine", dayKey(patch.semaine ?? ref));
    const m = patch.membre === undefined ? memberFilter : patch.membre;
    if (m) p.set("membre", m);
    const v = patch.vue ?? (view === "month" ? "mois" : view === "day" ? "jour" : "semaine");
    p.set("vue", v);
    const d = patch.densite ?? (compact ? "compacte" : "");
    if (d) p.set("densite", d);
    return `/app/agenda?${p}`;
  };

  // « J'ai du retard » : seulement pour ceux qui ont encore un rendez-vous confirmé aujourd'hui.
  const now = new Date();
  const soon = canManage && ctx.canApp("rdv") ? (await db.select({ m: appointments.memberId, startsAt: appointments.startsAt, lateMinutes: appointments.lateMinutes, lateFor: appointments.lateFor }).from(appointments).where(and(eq(appointments.businessId, ctx.business.id), eq(appointments.kind, "appointment"), eq(appointments.status, "confirmed"), gte(appointments.startsAt, now), lt(appointments.startsAt, dayBounds(now, tz).end)))).map((a) => ({ m: a.m, late: lateOf(a) > 0 })) : [];
  const lateTeam = team.filter((m) => soon.some((s) => s.m === m.id)).map((m) => ({ id: m.id, name: m.name }));

  const step = (n: number) => (view === "month" ? addMonths(ref, n) : addDays(ref, view === "day" ? n : 7 * n));
  const label =
    view === "month"
      ? formatDay(monthStart, tz, "MMMM yyyy", t.locale).replace(/^./, (c) => c.toUpperCase())
      : view === "day"
      ? formatDay(ref, tz, "EEEE d MMMM yyyy", t.locale).replace(/^./, (c) => c.toUpperCase())
      : `${formatDay(range.start, tz, "d MMM", t.locale)} – ${formatDay(addDays(range.start, 6), tz, "d MMM yyyy", t.locale)}`;

  const pill = (active: boolean) => cn("relative rounded-full border px-3 py-1.5 text-sm font-medium", active ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border bg-surface text-muted hover:text-text");
  const seg = (active: boolean) => cn("relative px-3 text-sm leading-9 font-medium", active ? "bg-surface-muted text-text" : "text-muted hover:text-text");

  return (
    <>
      <PageHeader
        title={t("Agenda")}
        below={<DateJump label={label} current={dayKey(ref)} today={todayKey} href={qs({})} dayView={view === "month" ? (phone ? "jour" : "semaine") : view === "day" ? "jour" : "semaine"} member={memberFilter} />}
        action={
          <>
            <div className="flex items-center rounded-lg border border-border-strong bg-surface">
              <Link href={qs({ semaine: step(-1) })} className="relative flex size-10 items-center justify-center rounded-lg text-muted hover:text-text" aria-label={view === "month" ? t("Mois précédent") : view === "day" ? t("Jour précédent") : t("Semaine précédente")}>
                <LinkGlow /><ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
              <Link href={qs({ semaine: new Date() })} className="relative border-x border-border px-3 text-sm leading-10 font-medium hover:bg-surface-muted"><LinkGlow />
                {t("Aujourd'hui")}
              </Link>
              <Link href={qs({ semaine: step(1) })} className="relative flex size-10 items-center justify-center rounded-lg text-muted hover:text-text" aria-label={view === "month" ? t("Mois suivant") : view === "day" ? t("Jour suivant") : t("Semaine suivante")}>
                <LinkGlow /><ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            {canManage ? (
              <>
                {lateTeam.length ? <LateButton team={lateTeam} start={lateTeam.find((m) => m.id === memberFilter)?.id ?? lateTeam.find((m) => m.id === ctx.member.id)?.id ?? lateTeam[0]!.id} late={soon.some((s) => s.late)} /> : null}
                <ButtonLink href="/app/agenda/bloquer" variant="secondary" icon={<Ban className="size-4" aria-hidden="true" />}>
                  Bloquer
                </ButtonLink>
                <ButtonLink href="/app/agenda/nouveau" icon={<Plus className="size-4" aria-hidden="true" />}>
                  {t("Nouveau rendez-vous")}
                </ButtonLink>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-border-strong bg-surface" role="group" aria-label="Vue">
          <Link href={qs({ vue: "jour" })} className={seg(view === "day")} aria-current={view === "day" ? "page" : undefined}><LinkGlow />{t("Jour")}</Link>
          <Link href={qs({ vue: "semaine" })} className={cn(seg(view === "week"), "border-l border-border")} aria-current={view === "week" ? "page" : undefined}><LinkGlow />{t("Semaine")}</Link>
          <Link href={qs({ vue: "mois" })} className={cn(seg(view === "month"), "border-l border-border")} aria-current={view === "month" ? "page" : undefined}><LinkGlow />{t("Mois")}</Link>
        </div>
        {view === "week" ? (
          <div className="flex overflow-hidden rounded-lg border border-border-strong bg-surface sky:max-sm:hidden" role="group" aria-label="Densité">
            <Link href={qs({ densite: "" })} className={seg(!compact)}>Confortable</Link>
            <Link href={qs({ densite: "compacte" })} className={cn(seg(compact), "border-l border-border")}>Compacte</Link>
          </div>
        ) : null}
        {canManage && ctx.canApp("rdv") ? <FreeSlotsButton member={memberFilter ?? ""} /> : null}
        {team.length > 1 ? (
          <div className="flex flex-wrap gap-2 sm:ml-auto sky:max-sm:-mx-4 sky:max-sm:basis-[calc(100%+2rem)] sky:max-sm:flex-nowrap sky:max-sm:overflow-x-auto sky:max-sm:px-4 sky:max-sm:py-1 sky:max-sm:[scrollbar-width:none] sky:max-sm:[&>*]:shrink-0" role="group" aria-label={t("Filtrer par membre")}>
            <Link href={qs({ membre: null })} className={pill(!memberFilter)}><LinkGlow />{t("Toute l'équipe")}</Link>
            {team.map((m) => (
              <Link key={m.id} href={qs({ membre: m.id })} className={pill(memberFilter === m.id)}><LinkGlow />{m.name}</Link>
            ))}
          </div>
        ) : null}
      </div>

      {phone && params.vue ? <RememberView view={asked} /> : null}
      {view === "day" ? (
        <nav aria-label={t("Jours de la semaine")} className="mb-4 grid grid-cols-7 gap-1 rounded-xl border border-border bg-surface p-1.5">
          {Array.from({ length: 7 }, (_, i) => addDays(weekBounds(ref, tz).start, i)).map((d) => {
            const on = dayKey(d) === dayKey(ref);
            return (
              <Link key={dayKey(d)} href={qs({ semaine: d })} scroll={false} aria-current={on ? "date" : undefined} className={cn("relative flex min-h-14 flex-col items-center justify-center rounded-lg text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent", on ? "bg-accent text-accent-foreground" : dayKey(d) === todayKey ? "text-accent hover:bg-surface-muted" : "text-text hover:bg-surface-muted")}>
                <LinkGlow />
                <span className={cn("text-xs", !on && "text-muted")}>{formatDay(d, tz, "EEE", t.locale)}</span>
                <span className="text-base font-semibold tabular-nums">{formatDay(d, tz, "d", t.locale)}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
      {view === "week" ? (
        <WeekView items={items} offs={offs} range={range} tz={tz} todayKey={todayKey} team={team} memberFilter={memberFilter} hourPx={HOUR_PX} single={false} dayHref={(d) => qs({ semaine: d, vue: "jour" })} canManage={canManage} openRange={openRange} />
      ) : (
        <SwipePages key={`${view}-${dayKey(ref)}-${memberFilter ?? ""}`} prev={qs({ semaine: step(-1) })} next={qs({ semaine: step(1) })}>
          {view === "month" ? <MonthView items={items} offs={offs} team={team} memberFilter={memberFilter} range={range} tz={tz} todayKey={todayKey} refMonth={dayKey(monthStart).slice(0, 7)} qs={qs} openAs={phone ? "jour" : "semaine"} /> : <WeekView items={items} offs={offs} range={range} tz={tz} todayKey={todayKey} team={team} memberFilter={memberFilter} hourPx={HOUR_PX} single={view === "day"} dayHref={(d) => qs({ semaine: d, vue: "jour" })} canManage={canManage} openRange={openRange} />}
        </SwipePages>
      )}

      <p className="mt-3 text-xs text-muted">
        {view !== "month" && canManage && !phone ? "Cliquez sur un espace libre pour créer un rendez-vous ou bloquer le créneau. " : ""}
        {t("Bordure en pointillés : demande en attente de confirmation. Zone hachurée : créneau bloqué, congé ou fermeture.")}
      </p>
    </>
  );
}

/** Colonnes des RDV qui se chevauchent dans une journée : chaque groupe qui se recoupe partage la largeur. */
function overlapLayout(list: { id: string; startsAt: Date; endsAt: Date }[]) {
  const sorted = [...list].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || b.endsAt.getTime() - a.endsAt.getTime());
  const out = new Map<string, { col: number; cols: number }>();
  let group: { id: string; col: number }[] = [];
  let colEnds: number[] = [];
  let groupEnd = 0;
  const flush = () => { for (const g of group) out.set(g.id, { col: g.col, cols: colEnds.length }); group = []; colEnds = []; };
  for (const a of sorted) {
    const s = a.startsAt.getTime();
    if (group.length && s >= groupEnd) flush();
    let col = colEnds.findIndex((end) => end <= s);
    if (col === -1) { col = colEnds.length; colEnds.push(0); }
    colEnds[col] = a.endsAt.getTime();
    group.push({ id: a.id, col });
    groupEnd = Math.max(groupEnd, a.endsAt.getTime());
  }
  flush();
  return out;
}

async function WeekView({ items, offs, range, tz, todayKey, team, memberFilter, hourPx, single, dayHref, canManage, openRange }: { items: AgendaItem[]; offs: DayOff[]; range: { start: Date }; tz: string; todayKey: string; team: { id: string; name: string }[]; memberFilter?: string; hourPx: number; single: boolean; dayHref: (d: Date) => string; canManage: boolean; openRange: { start: number | null; end: number | null } }) {
  const t = await appT();
  // Vue « toute l'équipe » : une colonne par membre dans chaque journée, pour que les RDV simultanés ne se superposent pas.
  const lanes: (string | null)[] = memberFilter ? [memberFilter] : team.length < 2 ? [team[0]?.id ?? null] : team.map((m) => m.id);
  const laneOf = (memberId: string | null) => Math.max(0, lanes.indexOf(memberId));

  let startHour = Math.min(DEFAULT_START, openRange.start ?? DEFAULT_START);
  let endHour = Math.max(DEFAULT_END, openRange.end ?? DEFAULT_END);
  const dayOf = (d: Date) => format(zoned(d, tz), "yyyy-MM-dd");
  for (const a of items) {
    startHour = Math.min(startHour, Math.floor(minutesOfDay(a.startsAt, tz) / 60));
    // Un RDV qui finit après minuit (ex. 23:30 – 00:30) étend la grille jusqu'à minuit.
    const crossesMidnight = dayOf(a.endsAt) !== dayOf(a.startsAt);
    endHour = Math.max(endHour, crossesMidnight ? 24 : Math.ceil(minutesOfDay(a.endsAt, tz) / 60));
  }
  endHour = Math.min(24, endHour);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const days = Array.from({ length: single ? 1 : 7 }, (_, i) => addDays(range.start, i));
  const cols = single ? "grid grid-cols-[56px_1fr]" : "grid grid-cols-[56px_repeat(7,1fr)]";
  // Petit écran : la semaine s'ouvre sur aujourd'hui.
  const todayAt = Math.max(0, days.findIndex((d) => format(zoned(d, tz), "yyyy-MM-dd") === todayKey));
  const nowMin = minutesOfDay(new Date(), tz);
  /** Minutes → hauteur, selon la vue (confortable ou compacte). */
  const at = (min: number) => `calc(var(--h, 56px) * ${min / 60})`;
  const dayKey = (d: Date) => format(zoned(d, tz), "yyyy-MM-dd");

  return (
    <Card className="overflow-hidden" style={{ "--h": `${hourPx}px` } as React.CSSProperties}>
      <WeekScroll index={todayAt}>
        <div style={single ? undefined : { minWidth: 56 + 7 * 110 }}>
          <div className={cn(cols, "border-b border-border", single && "border-b-0")}>
            <div className="sticky left-0 z-20 bg-surface" />
            {days.map((d) => {
              const key = dayKey(d);
              return (
                <div key={key} className={cn("snap-start border-l border-border px-2 text-center", single ? "empty:border-0 not-empty:py-2" : "py-2")}>
                  {single ? null : (
                    <Link href={dayHref(d)} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-accent" aria-label={formatDay(d, tz, "EEEE d MMMM", t.locale)}>
                      <p className="text-xs text-muted uppercase">{formatDay(d, tz, "EEE", t.locale)}</p>
                      <p className={cn("mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full text-sm font-semibold", key === todayKey && "bg-accent text-accent-foreground")}>{formatDay(d, tz, "d", t.locale)}</p>
                    </Link>
                  )}
                  {(() => {
                    // Journée entière fermée pour toute la colonne : l'établissement, ou le seul membre affiché.
                    const off = offs.find((o) => o.date === key && o.isClosed && (!o.memberId || lanes.length === 1));
                    if (off) return <p className="mt-0.5 truncate text-[11px] font-medium text-muted" title={t(offLabel(off))}>{t(offLabel(off))}</p>;
                    const away = offs.filter((o) => o.date === key && o.memberId && o.isClosed).map((o) => team.find((m) => m.id === o.memberId)?.name?.split(" ")[0]).filter(Boolean);
                    return away.length ? <p className="mt-0.5 truncate text-[11px] text-muted" title={away.join(", ")}>{t("Congé")} : {away.join(", ")}</p> : null;
                  })()}
                </div>
              );
            })}
          </div>
          <div className={cols}>
            <div className="sticky left-0 z-20 bg-surface">
              {hours.map((h) => (
                <div key={h} className="relative pr-2 pt-1 text-right text-xs leading-none text-muted tabular-nums" style={{ height: at(60) }}>
                  {String(h).padStart(2, "0")}:00
                </div>
              ))}
            </div>
            {days.map((d) => {
              const key = dayKey(d);
              const dayItems = items.filter((a) => dayKey(a.startsAt) === key);
              // Semaine : pas une colonne par personne (illisible à 7 jours), mais côte à côte seulement quand des RDV se chevauchent.
              const place = overlapLayout(dayItems.filter((a) => !(a.kind === "block" && a.memberId === null)));
              return (
                <div key={key} className="relative border-l border-border" style={{ height: at(hours.length * 60) }}>
                  {hours.map((h) => (
                    <div key={h} className="pointer-events-none border-b border-border/70" style={{ height: at(60), backgroundImage: "linear-gradient(to bottom, transparent calc(50% - 0.5px), color-mix(in srgb, var(--border) 45%, transparent) calc(50% - 0.5px), color-mix(in srgb, var(--border) 45%, transparent) calc(50% + 0.5px), transparent calc(50% + 0.5px))" }} />
                  ))}
                  <DayClickLayer day={key} startHour={startHour} hours={hours.length} lanes={lanes} canManage={canManage} />
                  {offs.filter((o) => o.date === key).flatMap((o) => {
                    // Fermeture de l'établissement : toute la journée ; congé d'un membre : sa colonne.
                    // Ici les RDV ne sont pas rangés par personne : le congé d'un membre n'est hachuré que dans sa vue seule
                    // (sinon il est indiqué sous la date).
                    if (o.memberId && lanes.length > 1) return [];
                    const width = 100;
                    const left = 0;
                    const toM = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
                    // Journée fermée : toute la grille ; horaires spéciaux : en dehors des plages ouvertes.
                    const open = o.isClosed ? [] : [...o.hours].map((h) => ({ start: toM(h.start), end: toM(h.end) })).sort((x, y) => x.start - y.start);
                    const zones: { start: number; end: number }[] = [];
                    let cur = startHour * 60;
                    for (const r of open) { if (r.start > cur) zones.push({ start: cur, end: r.start }); cur = Math.max(cur, r.end); }
                    if (cur < endHour * 60) zones.push({ start: cur, end: endHour * 60 });
                    return zones.map((z, i) => (
                      <div
                        key={`off-${o.memberId ?? "all"}-${i}`}
                        className="pointer-events-none absolute z-[1] overflow-hidden px-1.5 pt-1 text-[11px] font-medium text-muted"
                        style={{ top: at(z.start - startHour * 60), height: at(z.end - z.start), left: `${left}%`, width: `${width}%`, backgroundImage: HATCH }}
                        title={t(offLabel(o))}
                      >
                        {i === 0 && (z.end - z.start) >= 45 ? <span className="rounded bg-surface/80 px-1">{t(offLabel(o))}</span> : null}
                      </div>
                    ));
                  })}
                  {key === todayKey && nowMin >= startHour * 60 && nowMin <= endHour * 60 ? (
                    <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger" style={{ top: at(nowMin - startHour * 60) }} aria-hidden="true" />
                  ) : null}
                  {dayItems.map((a) => {
                    const from = minutesOfDay(a.startsAt, tz) - startHour * 60;
                    const top = at(from);
                    const height = `min(max(${at((a.endsAt.getTime() - a.startsAt.getTime()) / 60000)} - 2px, 20px), ${at(hours.length * 60 - from)})`;
                    const color = itemColor(a);
                    // Blocage de tout l'établissement : toute la largeur de la journée.
                    const fullWidth = a.kind === "block" && a.memberId === null;
                    const slot = place.get(a.id) ?? { col: 0, cols: 1 };
                    const width = fullWidth ? 100 : 100 / slot.cols;
                    const left = fullWidth ? 0 : slot.col * width;
                    return (
                      <EventLink
                        key={a.id}
                        href={a.href}
                        summary={{
                          title: a.title,
                          time: `${formatTime(a.startsAt, tz)} – ${formatTime(a.endsAt, tz)}`,
                          kindLabel: a.kind === "block" ? (a.memberId ? "Indisponible" : t("Établissement fermé")) : a.kind === "group" ? t("Cours collectif") : null,
                          service: a.kind === "appointment" ? a.serviceName : a.kind === "group" ? a.serviceName : null,
                          member: a.memberName,
                          phone: a.kind === "appointment" ? a.phone : null,
                          note: a.internalNote && a.kind !== "block" ? a.internalNote : null,
                          status: a.status === "pending" ? t("À confirmer") : null,
                          color,
                        }}
                        className={cn(
                          "absolute z-[5] [container-type:size] overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-xs leading-tight text-text rdv-bloc",
                          a.status === "pending" && "border-dashed",
                          a.kind === "block" ? "bg-[repeating-linear-gradient(135deg,#f4f4f5,#f4f4f5_6px,#e4e4e7_6px,#e4e4e7_12px)]" : "rdv-plein",
                        )}
                        style={{ top, height, left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, borderLeftColor: color, "--rdv": color } as CSSProperties}
                      >
                        <p className="truncate font-semibold [@container(min-height:30px)]:whitespace-normal">
                          {a.kind === "group" ? <Users className="mr-1 inline size-3" aria-hidden="true" /> : null}
                          {t(a.title)}
                        </p>
                        {/* Deuxième ligne : seulement si la case est assez haute. */}
                          <p className="hidden truncate opacity-80 [@container(min-height:23px)_and_(min-width:85px)]:block [@container(min-height:44px)]:block [@container(min-height:44px)]:whitespace-normal">
                            {formatTime(a.startsAt, tz)} · {a.kind === "block" ? (a.memberId ? "Indisponible" : t("Établissement fermé")) : a.kind === "group" ? t("Cours collectif") : a.serviceName}
                          </p>
                      </EventLink>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </WeekScroll>
    </Card>
  );
}

async function MonthView({ items, offs, team, memberFilter, range, tz, todayKey, refMonth, qs, openAs }: { openAs: string; items: AgendaItem[]; offs: DayOff[]; team: { id: string; name: string }[]; memberFilter?: string; range: { start: Date; end: Date }; tz: string; todayKey: string; refMonth: string; qs: (p: { semaine?: Date; vue?: string }) => string }) {
  const t = await appT();
  const days: Date[] = [];
  for (let d = range.start; d < range.end; d = addDays(d, 1)) days.push(d);
  const dayKey = (d: Date) => format(zoned(d, tz), "yyyy-MM-dd");
  const weekdays = [t("Lun"), t("Mar"), t("Mer"), t("Jeu"), t("Ven"), t("Sam"), t("Dim")];

  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border bg-surface-muted">
        {weekdays.map((w) => (
          <p key={w} className="px-2 py-2 text-center text-xs font-medium text-muted uppercase">{w}</p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = dayKey(d);
          const dayItems = items.filter((a) => dayKey(a.startsAt) === key && a.kind !== "block");
          const blocked = items.some((a) => dayKey(a.startsAt) === key && a.kind === "block");
          const outside = !key.startsWith(refMonth);
          // Fermé pour tout le monde affiché : l'établissement, ou le membre filtré / le seul membre.
          const dayOffs = offs.filter((o) => o.date === key);
          const whole = dayOffs.find((o) => o.isClosed && (!o.memberId || memberFilter || team.length < 2));
          const partial = whole ? [] : dayOffs.filter((o) => o.memberId && o.isClosed);
          return (
            <div key={key} className={cn("min-h-24 min-w-0 border-border p-1.5 sm:min-h-28", i % 7 !== 0 && "border-l", i >= 7 && "border-t", outside && "bg-surface-muted/60")} style={whole ? { backgroundImage: HATCH } : undefined}>
              <Link href={qs({ semaine: d, vue: openAs })} className={cn("mb-1 inline-flex size-7 items-center justify-center rounded-full text-sm font-medium hover:bg-surface-muted", key === todayKey && "bg-accent text-accent-foreground hover:bg-accent", outside && "text-muted")} aria-label={`Voir la semaine du ${formatDay(d, tz, undefined, t.locale)}`}>
                {formatDay(d, tz, "d", t.locale)}
              </Link>
              {blocked ? <span className="ml-1 inline-block size-2 rounded-full bg-border-strong align-middle" title={t("Créneau bloqué ce jour-là")} /> : null}
              {whole ? <p className="mb-0.5 truncate rounded bg-surface/80 px-1 text-[11px] font-medium text-muted" title={t(offLabel(whole))}>{t(offLabel(whole))}</p> : null}
              {partial.length ? <p className="mb-0.5 truncate px-1 text-[11px] text-muted" title={partial.map((o) => team.find((m) => m.id === o.memberId)?.name).join(", ")}>{t("Congé")} : {partial.map((o) => team.find((m) => m.id === o.memberId)?.name?.split(" ")[0]).join(", ")}</p> : null}
              {dayItems.length ? (
                <Link href={qs({ semaine: d, vue: openAs })} className="block rounded bg-accent-soft px-1 py-0.5 text-center text-[11px] font-semibold text-accent-soft-foreground sm:hidden">
                  {dayItems.length}
                </Link>
              ) : null}
              <ul className="hidden space-y-0.5 sm:block">
                {dayItems.slice(0, 3).map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className={cn("block truncate rounded px-1 py-0.5 text-[11px] leading-tight rdv-bloc rdv-plein sm:text-xs", a.status === "pending" && "outline-1 outline-dashed")} style={{ "--rdv": itemColor(a), outlineColor: itemColor(a) } as CSSProperties}>
                      <span className="font-medium tabular-nums">{formatTime(a.startsAt, tz)}</span> {t(a.title)}
                    </Link>
                  </li>
                ))}
              </ul>
              {dayItems.length > 3 ? (
                <Link href={qs({ semaine: d, vue: openAs })} className="mt-0.5 hidden px-1 text-xs font-medium text-accent hover:text-accent-hover sm:block">
                  +{dayItems.length - 3}
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
