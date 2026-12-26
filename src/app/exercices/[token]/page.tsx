import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { resolvePublicLocale } from "@/i18n/server";
import { KeepHandy } from "@/components/exercises/keep-handy";
import { PatientPlan } from "@/components/exercises/patient-plan";
import { fill, patientText, type PatientLocale } from "@/lib/exercises-text";
import { newerPlan, planByToken } from "@/server/exercises";

export const dynamic = "force-dynamic";
const base: Metadata = { title: { absolute: "Mes exercices · Skydev" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  return { ...base, manifest: `/exercices/${encodeURIComponent((await params).token)}/manifest.webmanifest`, appleWebApp: { capable: true, title: "Exercices" } };
}

/** Le programme d'un patient, ouvert avec son lien secret : aucun compte à créer. */
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const r = await planByToken((await params).token);
  if (!r) notFound();
  const l = await resolvePublicLocale((await searchParams).lang, r.customer.language);
  const locale: PatientLocale = l === "nl" || l === "en" ? l : "fr";
  const x = patientText(locale);
  const { plan, business } = r;
  const over = plan.status !== "active" || (plan.endsOn !== null && plan.endsOn < plan.today && !plan.logs.length);
  if (over) { const next = await newerPlan(business.id, r.customerId, plan.token); if (next) redirect(`/exercices/${next}`); }
  const early = plan.startsOn > plan.today;
  return (
    <main lang={locale} className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 py-6 sm:py-10">
      {over || early ? (
        <section className="my-auto rounded-3xl bg-surface p-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-balance">{over ? x.finished : fill(x.notStarted, { date: new Intl.DateTimeFormat(locale === "nl" ? "nl-BE" : locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${plan.startsOn}T12:00:00Z`)) })}</h1>
          <p className="mt-3 text-lg text-muted">{over ? fill(x.finishedText, { pro: business.name }) : plan.content.title}</p>
        </section>
      ) : <PatientPlan token={plan.token} locale={locale} pro={business.name} phone={business.phone} startsOn={plan.startsOn} endsOn={plan.endsOn} stage={plan.stage} today={plan.today} content={plan.content} logs={plan.logs}><KeepHandy token={plan.token} locale={locale} pro={business.name} linked={!!r.customer.userId} started={plan.logs.some((l) => l.validated)} /></PatientPlan>}
    </main>
  );
}
