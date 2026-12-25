"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { AppTile } from "@/components/apps/app-tile";
import { CATEGORY_LABEL, type AppCategory, type AppIcon as AppIconName, type AppId, type SkyApp } from "@/lib/apps";
import { fold, searchApps } from "@/lib/app-store";
import { cn } from "@/lib/cn";
import { setAppPinned } from "@/server/actions/apps";
import { useAppLocale, useT } from "@/components/app-locale";
import { CATEGORY_LABEL_EN } from "@/lib/apps-i18n";

type Item = { id: string; name: string; tagline: string; icon: AppIconName; href: string; billing: SkyApp["billing"]; category: AppCategory; installed: boolean; features: string[]; tags: string[]; slug: string | null; metiers: string[]; available: boolean; reach: "world" | "eu" | "be"; soon: boolean; soonNote: string | null };

const ORDER: AppCategory[] = ["clients", "finance", "operations", "equipe", "marketing", "services"];

const PILL = "inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-base font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";
const ADD = "bg-accent text-accent-foreground hover:bg-accent-hover";
const OPEN = "bg-surface-muted text-text group-hover:bg-border hover:bg-border-strong";

/** App store de l'espace professionnel, dans le style de l'accueil : une ligne par application (icône, nom, bouton), le détail s'ouvre au clic. */
export function AppStore({ items, canEdit, activeAddons, metiers, mine, country }: { items: Item[]; canEdit: boolean; activeAddons: string[]; metiers: { slug: string; nom: string }[]; mine: { slug: string; nom: string } | null; country: { name: string; canChange: boolean } }) {
  const router = useRouter();
  const t = useT();
  const locale = useAppLocale();
  const [q, setQ] = useState("");
  const [metier, setMetier] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [, start] = useTransition();
  const query = fold(q.trim());

  const shown = useMemo(() => {
    const pool = items.filter((a) => !metier || a.metiers.includes(metier));
    return query ? searchApps(pool as (Item & { id: AppId })[], query) : pool;
  }, [items, query, metier]);
  const filtering = !!query || !!metier;
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = items.find((a) => a.id === openId);
  // Le message de réussite s'efface seul ; une erreur reste jusqu'à l'action suivante.
  useEffect(() => {
    if (!msg?.ok) return;
    const id = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(id);
  }, [msg]);

  const toggle = (a: Item, add: boolean) => {
    setBusy(a.id);
    setMsg(null);
    start(async () => {
      const r = await setAppPinned(a.id, add);
      setBusy(null);
      setMsg(r.ok ? { ok: true, text: add ? (r.added?.length ? t("{app} est ajoutée à votre accueil, avec {needs} : indispensable, vous y créez vos produits et y suivez votre stock.", { app: a.name, needs: r.added.join(", ") }) : t("{app} est ajoutée à votre accueil.", { app: a.name })) : t("{app} est retirée de votre accueil.", { app: a.name }) } : { ok: false, text: r.error });
      router.refresh();
    });
  };

  const action = (a: Item, wide = false) => {
    if (!a.available || a.soon) return wide ? null : <span className="shrink-0 text-base text-muted">{a.available ? t("Bientôt") : t("Indisponible")}</span>;
    if (a.installed || !canEdit) return <Link href={a.href} className={cn(PILL, wide ? cn("w-full", ADD) : cn("relative z-10 max-sm:px-4", OPEN))} aria-label={t("Ouvrir {app}", { app: a.name })}>{t("Ouvrir")}</Link>;
    return (
      <button type="button" className={cn(PILL, ADD, wide ? "w-full" : "relative z-10 max-sm:px-4")} disabled={busy === a.id} aria-busy={busy === a.id || undefined} onClick={() => toggle(a, true)} aria-label={t("Ajouter {app}", { app: a.name })}>
        {busy === a.id ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}{t("Ajouter")}
      </button>
    );
  };

  const option = (a: Item) => a.billing === "addon" ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-sm font-medium text-accent-soft-foreground">{activeAddons.includes(a.id) ? t("Option active") : t("Option")}</span> : null;

  // Toute la ligne ouvre le détail ; le bouton, posé au-dessus, agit directement.
  const card = (a: Item) => (
    <li key={a.id} className="group relative flex items-center gap-3 rounded-[20px] bg-surface p-3.5 sm:gap-4 sm:p-4 transition-colors duration-150 hover:bg-surface-muted">
      <button type="button" onClick={() => { setMsg(null); setOpenId(a.id); }} className="absolute inset-0 cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Voir {app}", { app: a.name })} aria-haspopup="dialog" />
      <AppTile id={a.id} icon={a.icon} size="md" className="sm:size-14 sm:rounded-2xl" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-lg leading-snug font-semibold">{a.name}{option(a)}</p>
        <p className="text-[15px] leading-snug text-muted sm:text-base">{a.tagline}</p>
      </div>
      {action(a)}
    </li>
  );
  const grid = "grid gap-3 lg:grid-cols-2";
  const heading = "mb-3 text-lg font-semibold";

  return (
    <div>
      <h1 className="text-[34px] leading-tight font-bold tracking-[-0.03em] lg:text-[48px]">{t("App store")}</h1>
      <p className="mt-1 text-[17px] text-muted lg:text-xl">{t("Ajoutez une application : elle apparaîtra sur votre accueil.")}</p>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:mt-8">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <label htmlFor="as-q" className="sr-only">{t("Rechercher une application ou un métier")}</label>
          <input id="as-q" type="text" inputMode="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Chercher une application")} autoComplete="off" className="h-13 w-full rounded-full border border-transparent bg-surface pr-14 pl-13 text-[17px] placeholder:text-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30" />
          {q ? <button type="button" onClick={() => setQ("")} className="absolute top-1/2 right-1 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted hover:text-text" aria-label={t("Effacer la recherche")}><X className="size-5" aria-hidden="true" /></button> : null}
        </div>
        <div className="relative sm:w-72">
          <label htmlFor="as-m" className="sr-only">{t("Filtrer par métier")}</label>
          <select id="as-m" value={metier ?? ""} onChange={(e) => setMetier(e.target.value || null)} className="h-13 w-full cursor-pointer appearance-none rounded-full border border-transparent bg-surface pr-12 pl-5 text-[17px] font-medium focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30">
            <option value="">{t("Tous les métiers")}</option>
            {[...metiers].sort((x, y) => Number(y.slug === mine?.slug) - Number(x.slug === mine?.slug)).map((m) => <option key={m.slug} value={m.slug}>{m.nom}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
        </div>
      </div>

      {filtering ? (
        <section className="mt-9" aria-live="polite" aria-labelledby="as-res">
          <h2 id="as-res" className={heading}>{shown.length ? t("{n} application(s)", { n: shown.length }).replace("(s)", shown.length > 1 ? "s" : "") : t("Aucune application trouvée")}</h2>
          <ul className={grid}>{shown.map(card)}</ul>
        </section>
      ) : (
        ORDER.map((cat) => {
          const list = items.filter((a) => a.category === cat);
          if (!list.length) return null;
          return (
            <section key={cat} className="mt-9" aria-labelledby={`as-${cat}`}>
              <h2 id={`as-${cat}`} className={heading}>{(locale === "en" ? CATEGORY_LABEL_EN : CATEGORY_LABEL)[cat]}</h2>
              <ul className={grid}>{list.map(card)}</ul>
            </section>
          );
        })
      )}

      <section className="mt-9 flex flex-col gap-4 rounded-[20px] bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">{t("Il vous manque quelque chose ?")}</h2>
          <p className="text-base text-muted">{t("Nous adaptons une application à votre façon de travailler ou en créons une pour vous.")}</p>
        </div>
        <Link href="/app/sur-mesure" className={cn(PILL, OPEN)}>{t("Demander une application")}</Link>
      </section>
      <p className="mt-6 text-center text-base text-muted">{t("Pays de l'entreprise : {country}.", { country: country.name })}{country.canChange ? <> <Link href="/app/reglages/etablissement#pays" className="inline-flex min-h-11 items-center font-medium text-accent hover:text-accent-hover">{t("Changer")}</Link></> : null}</p>

      {opened ? (
        <Detail app={opened} badge={option(opened)} onClose={() => setOpenId(null)}>
          {msg ? <p className={cn("mt-5 rounded-2xl px-4 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
          {opened.available && !opened.soon ? (
            <div className="mt-6 space-y-1">
              {action(opened, true)}
              <div className="flex flex-wrap justify-center gap-x-2">
                {opened.billing === "included" ? <Link href={`/app/sur-mesure?app=${opened.id}`} className={LINK}>{t("Personnaliser")}</Link> : null}
                {opened.installed && canEdit ? <button type="button" className={LINK} disabled={busy === opened.id} onClick={() => toggle(opened, false)} aria-label={t("Retirer {app} de l'accueil", { app: opened.name })}>{t("Retirer")}</button> : null}
              </div>
            </div>
          ) : opened.available ? (
            <p className="mt-6 rounded-2xl bg-surface-muted p-4 text-base"><strong className="block font-semibold">{t("Bientôt")}</strong>{opened.soonNote || t("Cette application est en construction. Elle sera comprise dans votre abonnement dès sa sortie.")}</p>
          ) : (
            <div className="mt-6">
              <p className="rounded-2xl bg-surface-muted p-4 text-base"><strong className="block font-semibold">{t("Pas disponible dans votre pays")}</strong>{opened.reach === "be" ? t("Cette application suit des règles propres à la Belgique (TVA, mentions légales, organismes belges). Une version pour votre pays peut être créée sur mesure.") : t("Cette application fonctionne avec des paiements en euros (zone euro). Une version pour votre pays peut être créée sur mesure.")}</p>
              <Link href={`/app/sur-mesure?app=${opened.id}`} className={cn(PILL, ADD, "mt-3 w-full")}>{t("La demander pour mon pays")}</Link>
            </div>
          )}
        </Detail>
      ) : msg ? (
        <p role={msg.ok ? "status" : "alert"} className="fixed inset-x-4 bottom-[max(6rem,calc(env(safe-area-inset-bottom)+6rem))] z-50 mx-auto w-fit max-w-lg rounded-2xl bg-text px-5 py-3.5 text-center text-base font-medium text-background shadow-xl lg:bottom-8">{msg.text}</p>
      ) : null}
    </div>
  );
}

const LINK = "inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-base font-medium text-muted transition-colors duration-150 hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

/** Le détail d'une application : ce qu'elle fait, pour qui, et les choix. Au centre sur ordinateur, en bas de l'écran sur téléphone. */
function Detail({ app, badge, onClose, children }: { app: Item; badge: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} aria-labelledby="as-detail" className="m-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-[28px] bg-surface text-text shadow-2xl backdrop:bg-black/50 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none">
      <div className="relative p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => ref.current?.close()} className="absolute top-4 right-4 inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
        <AppTile id={app.id} icon={app.icon} size="lg" className="size-20! rounded-[22px]!" />
        <h2 id="as-detail" className="mt-4 flex flex-wrap items-center gap-x-2 text-2xl font-bold tracking-tight">{app.name}{badge}</h2>
        <p className="mt-1 text-[17px] text-muted">{app.tagline}</p>
        {app.features.length ? <ul className="mt-5 space-y-3">{app.features.map((f) => <li key={f} className="flex gap-3 text-base leading-snug"><Check className="size-5 shrink-0 text-accent" aria-hidden="true" />{f}</li>)}</ul> : null}
        {app.tags.length ? <p className="mt-5 text-base text-muted">{t("Pour : {metiers}", { metiers: app.tags.slice(0, 4).join(", ") })}</p> : null}
        {children}
      </div>
    </dialog>
  );
}
