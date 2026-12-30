"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/components/app-locale";
import { DayLine } from "@/components/brand/sky-brand";
import { dayLine, isNight } from "@/lib/day";
import type { DayData } from "@/server/day-line";

/** Haut de l'accueil : la couleur du ciel, « Bonjour » et la ligne de la journée. Le même que dans l'application. */
export function DayBand({ name, data, now: first, tz, quiet, locale }: { name: string; data: DayData; now: string; tz: string; quiet: boolean; locale: string }) {
  const t = useT();
  const [now, setNow] = useState(first);
  useEffect(() => {
    const tick = () => setNow(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date()));
    const i = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", tick); };
  }, [tz]);
  const night = isNight(now);
  const sub = () => {
    if (!data) return quiet ? t("Rien d'urgent aujourd'hui.") : "";
    if (data.kind === "commandes") return data.open ? (data.open > 1 ? t("{n} commandes en cours", { n: data.open }) : t("1 commande en cours")) : t("Aucune commande en cours");
    const next = data.steps.find((s) => s.start > now);
    if (next) return next.who ? t("Prochain : {name} à {time}", { name: next.who, time: next.start }) : t("Prochain rendez-vous à {time}", { time: next.start });
    const today = !data.steps.length ? t("Rien de prévu aujourd'hui.") : data.steps.some((s) => s.end > now) ? t("Dernier rendez-vous en cours.") : t("Journée terminée.");
    if (!data.next) return today;
    const day = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${data.next.day}T12:00:00Z`));
    return `${today} ${t("Prochain : {day} à {time}", { day, time: data.next.start })}`;
  };
  const text = sub();
  return (
    <section data-sky={night ? "nuit" : "aube"} className="-mx-4 -mt-4 mb-7 rounded-b-[32px] px-5 pt-5 pb-6 sm:-mx-6 sm:px-6 lg:mx-0 lg:mt-0 lg:mb-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:items-center lg:gap-10 lg:rounded-[32px] lg:px-12 lg:py-8">
      <div>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.03em] lg:text-[48px]">{t(night ? "Bonsoir {name}" : "Bonjour {name}", { name })}</h1>
        {text ? <p className="mt-1 text-[17px] text-(--sky-muted) lg:text-xl">{text}</p> : null}
      </div>
      {data ? <Link href={data.href} aria-label={`${t("Ma journée")}. ${text}`} className="mt-4 block max-w-[34rem] rounded-2xl transition-transform duration-200 hover:scale-[1.015] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current motion-reduce:transform-none lg:mt-0"><DayLine {...dayLine(data.steps, now)} label={t("Ma journée")} /></Link> : null}
    </section>
  );
}
