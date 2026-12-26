import type { ReactNode } from "react";
import { Check } from "lucide-react";

/** Mise en page des pages légales : sommaire + sections numérotées. */
export function LegalPage({ title, updated, sections, brand = "Branshee", brief }: { title: string; updated: string; /** Le résumé « En bref », en langage simple. */ brief?: string[]; sections: { id: string; title: string; body: ReactNode }[]; brand?: string }) {
  return (
    <div className={`mx-auto px-4 py-14 sm:px-6 sm:py-20 ${brief ? "max-w-[88rem]" : "max-w-6xl"}`}>
      <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-sm text-muted">Dernière mise à jour : {updated} — {brand}, Belgique</p>
      {brief ? (
        <section aria-labelledby="en-bref" className="mt-8 rounded-[22px] bg-surface p-6 sm:p-8">
          <h2 id="en-bref" className="text-xl font-semibold">En bref</h2>
          <ul className="mt-4 grid gap-x-10 gap-y-3 text-base leading-relaxed md:grid-cols-2">
            {brief.map((b) => <li key={b} className="flex gap-3"><Check className="mt-1 size-4 shrink-0" aria-hidden="true" /><span>{b}</span></li>)}
          </ul>
          <p className="mt-4 text-sm text-muted">Ce résumé vous aide à comprendre. Seul le texte complet ci-dessous engage les parties.</p>
        </section>
      ) : null}
      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-sm font-semibold">Sommaire</p>
          <ol className="mt-3 space-y-2 text-sm">
            {sections.map((s, i) => (
              <li key={s.id}><a href={`#${s.id}`} className="text-muted hover:text-text">{i + 1}. {s.title}</a></li>
            ))}
          </ol>
        </nav>
        <div className="prose-article max-w-prose text-[15px] text-text/90 [&_h2]:mt-0">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24 border-b border-border pb-8 last:border-0">
              <h2>{i + 1}. {s.title}</h2>
              {s.body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
