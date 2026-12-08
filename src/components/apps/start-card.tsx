import Link from "next/link";
import { ArrowRight, CalendarCheck, Check, Mail, MessageCircle, QrCode, Share2, X } from "lucide-react";
import { closeStartCard } from "@/server/actions/business";
import { CopyLink } from "@/components/app/copy-link";
import { cn } from "@/lib/cn";

/**
 * Accueil d'un nouveau venu (app RDV) : une seule chose à faire à la fois.
 * Tant que la page n'est pas en ligne : les 3 étapes et un gros bouton. Ensuite, tant que les rendez-vous n'arrivent pas : partager le lien.
 */
function Close({ card, label }: { card: "guide" | "share"; label: string }) {
  return (
    <form action={closeStartCard} className="absolute top-2 right-2">
      <input type="hidden" name="card" value={card} />
      <button type="submit" aria-label={label} title={label} className="flex size-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><X className="size-5" aria-hidden="true" /></button>
    </form>
  );
}

export function StartCard({ services, hours, done, url, auto = false }: { services: number; hours: boolean; done: boolean; url: string; auto?: boolean }) {
  if (done) {
    const text = encodeURIComponent(`Prenez rendez-vous en ligne ici : ${url}`);
    const share = [
      { href: `https://wa.me/?text=${text}`, label: "WhatsApp", icon: MessageCircle },
      { href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, label: "Facebook", icon: Share2 },
      { href: `mailto:?subject=${encodeURIComponent("Prenez rendez-vous en ligne")}&body=${text}`, label: "E-mail", icon: Mail },
    ];
    return (
      <section aria-labelledby="start-h" className="relative mx-auto mb-8 max-w-3xl rounded-2xl border border-accent/30 bg-accent-soft p-5 sm:p-6">
        <Close card="share" label="Fermer" />
        <h2 id="start-h" className="pr-10 text-lg font-semibold">Partagez votre page pour recevoir vos rendez-vous</h2>
        <p className="mt-1 text-sm text-muted">Votre page est en ligne. Envoyez ce lien à vos clients, mettez-le sur Facebook, Instagram ou votre carte de visite : ils réservent seuls.</p>
        <div className="mt-4"><CopyLink url={url} trackShare /></div>
        <div className="mt-3 flex flex-wrap gap-2">
          {share.map((s) => (
            <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <s.icon className="size-4" aria-hidden="true" />{s.label}
            </a>
          ))}
          <Link href="/app/page-de-reservation/partager" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <QrCode className="size-4" aria-hidden="true" />QR code à imprimer
          </Link>
        </div>
      </section>
    );
  }
  const steps = [
    { label: "Ajoutez vos prestations", ok: services > 0, n: 2 },
    { label: "Indiquez vos horaires", ok: hours, n: 3 },
    { label: "Mettez votre page en ligne et partagez-la", ok: false, n: 5 },
  ];
  const next = steps.find((s) => !s.ok)!;
  const started = services > 0 || hours;
  return (
    <section aria-labelledby="start-h" className="relative mx-auto mb-8 max-w-3xl rounded-2xl border border-accent/30 bg-accent-soft p-5 sm:p-6">
      <Close card="guide" label="Fermer le guide" />
      <div className="flex items-start gap-4">
        <span className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground sm:flex" aria-hidden="true"><CalendarCheck className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="start-h" className="pr-10 text-lg font-semibold">{started ? "Encore un peu : votre page de rendez-vous est presque prête" : "Pour commencer : mettez votre page de rendez-vous en ligne"}</h2>
          <p className="mt-1 text-sm text-muted">Environ 10 minutes, on vous guide pas à pas. Le reste peut attendre.</p>
          <ol className="mt-4 space-y-2">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3 text-[15px]">
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold", s.ok ? "bg-success text-surface" : s === next ? "bg-accent text-accent-foreground" : "border border-border-strong bg-surface text-muted")} aria-hidden="true">{s.ok ? <Check className="size-4" /> : i + 1}</span>
                <span className={cn(s.ok && "text-muted line-through", s === next && "font-medium")}>{s.label}{s.ok ? <span className="sr-only"> (fait)</span> : null}</span>
              </li>
            ))}
          </ol>
          <Link href={`/app/demarrer/rdv?etape=${started ? next.n : 1}`} className="group mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto">
            {started ? "Continuer" : "Commencer"}<ArrowRight className="size-5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          {auto && !services ? <p className="mt-3 text-sm text-muted">Pas envie de tout taper ? <Link href="/app/demarrer/rdv/auto" className="font-medium text-accent underline-offset-2 hover:underline">Envoyez une photo de vos tarifs, on prépare tout pour vous</Link>.</p> : null}
        </div>
      </div>
    </section>
  );
}
