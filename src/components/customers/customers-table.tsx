"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronRight, Phone, Trash2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { deleteCustomers } from "@/server/actions/customers";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

type Row = { id: string; name: string; email: string | null; phone: string | null; blocked: boolean; count: number; last: string | null; next: string | null; member: string | null };

/** Une couleur par personne, toujours la même : on repère quelqu'un d'un coup d'œil. Texte blanc lisible sur chacune. */
const TINTS = ["#4f46e5", "#0e7490", "#0f766e", "#15803d", "#a16207", "#c2410c", "#be185d", "#7e22ce", "#1d4ed8", "#475569"];
const tint = (name: string) => TINTS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export function CustomersTable({ rows, term, filtered, canDelete, showMember }: { rows: Row[]; term: string; filtered: boolean; canDelete: boolean; /** Praticien : utile seulement à plusieurs. */ showMember: boolean }) {
  const t = useT();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  // Les cases à cocher n'apparaissent que pour supprimer plusieurs fiches.
  const [picking, setPicking] = useState(false);
  const all = rows.length > 0 && selected.length === rows.length;

  if (rows.length === 0)
    return <div className="rounded-[22px] bg-surface"><EmptyState icon={<UserRound />} title={filtered ? `Aucun ${term} trouvé` : `Pas encore de ${term}`} description={filtered ? t("Modifiez la recherche ou les filtres.") : `Vos ${term}s apparaîtront ici dès leur première réservation. Vous pouvez aussi en ajouter un vous-même.`} /></div>;

  const visit = (c: Row) => (c.last ? t("Dernière visite : {date}", { date: c.last }) : t("Pas encore venu"));
  return (
    <>
      {canDelete && picking ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[22px] bg-accent-soft px-5 py-3 text-base">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"><input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : rows.map((r) => r.id))} className="size-5 accent-[var(--accent)]" />{t("Tout sélectionner")}{selected.length ? ` (${selected.length})` : ""}</label>
          {confirm ? (
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-danger">{t("Supprimer ces fiches, leurs dossiers et leurs rendez-vous ?")}</span>
              <Button variant="ghost" onClick={() => setConfirm(false)} disabled={pending}>{t("Non")}</Button>
              <Button variant="danger" loading={pending} onClick={() => start(async () => { await deleteCustomers(selected); setSelected([]); setConfirm(false); setPicking(false); })}>{t("Oui, supprimer")}</Button>
            </span>
          ) : (
            <span className="ml-auto flex items-center gap-2">
              <Button variant="ghost" onClick={() => { setSelected([]); setPicking(false); setConfirm(false); }}>{t("Annuler")}</Button>
              <Button variant="danger" disabled={!selected.length} icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm(true)}>{t("Supprimer")}</Button>
            </span>
          )}
        </div>
      ) : null}
      {/* Une personne = une ligne ; toute la ligne ouvre la fiche, le numéro appelle. Ce qu'on ne sait pas n'est pas écrit. */}
      <ul className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">
        {rows.map((c) => {
          const on = selected.includes(c.id);
          return (
            <li key={c.id} className={cn("relative flex min-h-[84px] items-center gap-3 sm:gap-4 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-muted sm:px-5", on && "bg-accent-soft hover:bg-accent-soft")}>
              {picking ? <input type="checkbox" checked={on} onChange={() => setSelected((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id]))} className="size-5 shrink-0 accent-[var(--accent)] after:absolute after:inset-0 after:cursor-pointer" aria-label={t("Sélectionner {name}", { name: c.name })} /> : null}
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full text-base font-semibold text-white" style={{ backgroundColor: tint(c.name) }} aria-hidden="true">{initials(c.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-[17px] leading-snug font-semibold">
                  {picking ? <span className="wrap-anywhere">{c.name}</span> : <Link href={`/app/clients/${c.id}`} className="wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent">{c.name}</Link>}
                  {c.blocked ? <Badge tone="danger">{t("Bloqué")}</Badge> : null}
                </p>
                {c.email ? <p className="text-sm leading-snug wrap-anywhere text-muted sm:text-[15px]">{c.email.split("@")[0]}<wbr /><span className="inline-block max-w-full">@{c.email.split("@").slice(1).join("@")}</span></p> : null}
                <p className="mt-0.5 text-[15px] leading-snug text-muted lg:hidden">{c.next ? <span className="font-medium text-accent">{t("Rendez-vous le {date}", { date: c.next })}</span> : visit(c)}</p>
              </div>
              {showMember ? <p className="hidden w-36 shrink-0 text-base text-muted xl:block">{c.member}</p> : null}
              <div className="hidden w-52 shrink-0 text-base lg:block">
                <p className="text-muted">{visit(c)}</p>
                {c.next ? <p className="font-medium text-accent">{t("Rendez-vous le {date}", { date: c.next })}</p> : null}
              </div>
              <div className="flex shrink-0 justify-end sm:w-52">
                {c.phone && !picking ? (
                  <a href={`tel:${c.phone.replace(/[^+0-9]/g, "")}`} aria-label={t("Appeler {name}", { name: c.name })} className="relative z-10 inline-flex size-11 items-center justify-center gap-2 rounded-full bg-surface-muted text-base font-medium whitespace-nowrap tabular-nums transition-colors duration-150 hover:bg-border focus-visible:outline-2 focus-visible:outline-accent sm:w-auto sm:px-4">
                    <Phone className="size-4 shrink-0" aria-hidden="true" /><span className="max-sm:hidden">{c.phone}</span>
                  </a>
                ) : null}
              </div>
              {picking ? null : <ChevronRight className="size-5 shrink-0 text-muted max-sm:hidden" aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      {canDelete && !picking && rows.length > 1 ? <div className="mt-3 flex justify-center"><button type="button" onClick={() => setPicking(true)} className="min-h-11 cursor-pointer rounded-full px-4 text-base text-muted transition-colors duration-150 hover:text-text focus-visible:outline-2 focus-visible:outline-accent">{t("Sélectionner plusieurs fiches")}</button></div> : null}
    </>
  );
}
