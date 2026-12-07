import type { Metadata } from "next";
import { Check, Phone } from "lucide-react";
import { OwnPageForm } from "@/components/public/own-page-form";
import { SELF_TRADES } from "@/lib/prospect-pages";

export const metadata: Metadata = {
  title: "Voyez votre page de réservation en 10 secondes · Skydev",
  description: "Écrivez votre nom, choisissez votre métier : vous voyez tout de suite à quoi ressemblerait votre page pour prendre rendez-vous ou commander en ligne. Gratuit, sans inscription.",
};

const PHONE = process.env.SKYDEV_CONTACT_PHONE || "+32 477 44 39 88";

/** Le visiteur crée lui-même son aperçu : nom + métier, puis il arrive sur sa page de présentation. */
export default function OwnPage() {
  return (
    <div className="min-h-dvh bg-background text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="text-base font-semibold tracking-tight">Skydev</span>
          <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="inline-flex min-h-10 items-center gap-1.5 truncate text-sm font-medium text-accent hover:underline"><Phone className="size-4" aria-hidden="true" />{PHONE}</a>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Voyez votre page de réservation en 10 secondes</h1>
        <p className="mt-3 text-lg text-muted">Répondez à deux questions. Vous voyez tout de suite à quoi ressemblerait votre page, avec des prestations d&apos;exemple.</p>
        <ul className="mt-5 space-y-2 text-base">
          {["Gratuit", "Sans inscription, sans carte bancaire", "Rien n'est publié : la page ne se voit qu'avec votre lien"].map((x) => (
            <li key={x} className="flex items-start gap-2"><Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />{x}</li>
          ))}
        </ul>
        <div className="relative mt-8 overflow-hidden rounded-2xl border border-border bg-surface p-5 sm:p-8">
          <OwnPageForm trades={SELF_TRADES.map(({ key, label }) => ({ key, label }))} />
        </div>
        <p className="mt-6 text-base text-muted">Une question ? Appelez Quentin au <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="font-medium text-accent underline">{PHONE}</a>.</p>
        <p className="mt-10 text-sm text-muted">Skydev · entreprise belge · TVA BE 1044.474.917</p>
      </main>
    </div>
  );
}
