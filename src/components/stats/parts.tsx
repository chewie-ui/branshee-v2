import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, ChartColumn } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { intlLocale, type T } from "@/lib/i18n/app";
import { evolution, fmtValue, type Range, type Unit } from "@/lib/stats";

/** Briques communes aux pages des Statistiques (serveur). */

const utc = (d: string) => new Date(`${d}T12:00:00Z`);

/** Libellés des barres (courts) et de la bulle (complets) pour la période. */
export function axis(r: Range, t: T) {
  const loc = intlLocale(t.locale);
  const fmt = (o: Intl.DateTimeFormatOptions) => (d: string) => new Intl.DateTimeFormat(loc, { timeZone: "UTC", ...o }).format(utc(d));
  if (r.unit === "month") return { labels: r.buckets.map((b) => fmt({ month: "short" })(b.from)), names: r.buckets.map((b) => fmt({ month: "long", year: "numeric" })(b.from)) };
  const short = r.id === "7j" ? fmt({ weekday: "short" }) : fmt({ day: "numeric", month: "short" });
  return { labels: r.buckets.map((b) => short(b.from)), names: r.buckets.map((b) => (r.unit === "week" ? t("Semaine du {date}", { date: fmt({ day: "numeric", month: "long" })(b.from) }) : fmt({ weekday: "long", day: "numeric", month: "long" })(b.from))) };
}

/** Évolution par rapport à la période précédente. Vert ou rouge seulement quand monter est bon ou mauvais signe. */
export function Delta({ cur, prev, t, good }: { cur: number; prev: number; t: T; good?: "up" | "down" }) {
  const e = evolution(cur, prev);
  if (e === null) return null;
  const up = e > 0, Icon = up ? ArrowUp : ArrowDown;
  const tone = !e || !good ? "text-muted" : (good === "up") === up ? "text-success" : "text-danger";
  return (
    <span className={cn("flex flex-wrap items-center gap-x-1.5 text-sm font-medium tabular-nums", tone)}>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">{e ? <Icon className="size-4" aria-hidden="true" /> : null}{e ? `${up ? "+" : "−"}${Math.min(999, Math.abs(e))} %` : t("Stable")}</span>
      <span className="font-normal text-muted">{t("par rapport à avant")}</span>
    </span>
  );
}

export function Tile({ label, value, unit = "n", prev, good, note, t }: { label: string; value: number | null; unit?: Unit; prev?: number; good?: "up" | "down"; note?: ReactNode; t: T }) {
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5">
      <p className="text-base text-muted">{t(label)}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{value === null ? "–" : fmtValue(value, unit, intlLocale(t.locale))}</p>
      {prev !== undefined && value !== null ? <Delta cur={value} prev={prev} good={good} t={t} /> : null}
      {note ? <p className="text-sm text-muted">{note}</p> : null}
    </Card>
  );
}

export const Tiles = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-3 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-4 lg:[&:has(>:nth-child(3):last-child)]:grid-cols-3">{children}</div>;

export function Panel({ title, note, children, className }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return <Card className={cn("min-w-0 p-5", className)}><h2 className="text-lg font-semibold">{title}</h2>{note ? <p className="text-sm text-muted">{note}</p> : null}<div className="mt-4">{children}</div></Card>;
}

/** Classement : le nom, la valeur et une barre à l'échelle du premier. */
export function Ranking({ title, rows, unit = "n", t, note }: { title: string; rows: { label: string; value: number; href?: string }[]; unit?: Unit; t: T; note?: string }) {
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Panel title={t(title)} note={note}>
      <ol className="space-y-1">
        {rows.map((r, i) => {
          const body = (
            <>
              <span className="flex items-baseline justify-between gap-4 text-base"><span className="min-w-0 break-words">{r.label}</span><span className="shrink-0 font-semibold tabular-nums">{fmtValue(r.value, unit, intlLocale(t.locale))}</span></span>
              <span className="mt-1.5 block h-2 rounded-full bg-surface-muted" aria-hidden="true"><span className="block h-full origin-left rounded-full bg-accent motion-safe:animate-[bar-fill_600ms_ease-out_backwards]" style={{ width: `${Math.max(1, (r.value / max) * 100)}%`, animationDelay: `${i * 50}ms` }} /></span>
            </>
          );
          return <li key={i}>{r.href ? <Link href={r.href} className="-mx-2 block rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{body}</Link> : <div className="py-2">{body}</div>}</li>;
        })}
      </ol>
    </Panel>
  );
}

/** Carte de l'aperçu : un chiffre, son évolution et ses barres ; elle ouvre la rubrique. */
export function OverviewCard({ href, title, value, unit = "n", prev, good, series, caption, t, children }: { href: string; title: string; value: number; unit?: Unit; prev: number; good?: "up" | "down"; series?: number[]; caption: string; t: T; children?: ReactNode }) {
  const max = Math.max(1, ...(series ?? []));
  return (
    <Link href={href} className="group flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:border-accent/60 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-safe:hover:-translate-y-1">
      <span className="flex items-center justify-between gap-3 text-lg font-semibold">{title}<ArrowRight className="size-5 -translate-x-1 text-accent opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transform-none" aria-hidden="true" /></span>
      <span className="mt-3 text-3xl font-bold tracking-tight tabular-nums">{fmtValue(value, unit, intlLocale(t.locale))}</span>
      <span className="text-base text-muted">{caption}</span>
      <Delta cur={value} prev={prev} good={good} t={t} />
      {series ? (
        <span className="mt-auto flex h-20 items-end gap-0.5 pt-4" aria-hidden="true">
          {series.map((v, i) => <span key={i} className={cn("min-w-0 flex-1 origin-bottom rounded-t-sm motion-safe:animate-[bar-rise_500ms_ease-out_backwards]", v ? "bg-accent" : "bg-surface-muted")} style={{ height: v ? `max(4px, ${(v / max) * 100}%)` : 4, animationDelay: `${i * 12}ms` }} />)}
        </span>
      ) : null}
      {children}
    </Link>
  );
}

export function Empty({ title, text, href, cta, t }: { title: string; text: string; href?: string; cta?: string; t: T }) {
  return (
    <Card className="p-10 text-center">
      <ChartColumn className="mx-auto size-10 text-accent" aria-hidden="true" />
      <p className="mt-4 text-lg font-semibold">{t(title)}</p>
      <p className="mx-auto mt-1 max-w-md text-base text-muted">{t(text)}</p>
      {href && cta ? <ButtonLink href={href} className="mt-6 h-12 px-6 text-base">{t(cta)}</ButtonLink> : null}
    </Card>
  );
}
