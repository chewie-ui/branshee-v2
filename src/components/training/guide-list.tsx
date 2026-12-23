"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, GraduationCap, Play, Search } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import { fileUrl } from "@/components/training/use-upload";
import { cn } from "@/lib/cn";
import { clock } from "@/lib/training";

export type GuideCard = { id: string; title: string; category: string | null; summary: string | null; posterId: string | null; videoId: string | null; videoSeconds: number | null; published: boolean; steps: number; learned: boolean; before: boolean };
const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Toutes les fiches. L'employé voit d'abord ce qu'il lui reste à apprendre. */
export function GuideList({ guides, manager, base = "/app/formation", access }: { guides: GuideCard[]; manager: boolean; base?: string; access?: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const cats = [...new Set(guides.map((g) => g.category).filter((c): c is string => !!c))];
  const words = flat(q).split(/\s+/).filter(Boolean);
  const shown = guides.filter((g) => (!cat || g.category === cat) && words.every((w) => flat(`${g.title} ${g.category ?? ""} ${g.summary ?? ""}`).includes(w)));
  const groups = manager ? [{ label: null, rows: shown }] : [{ label: t("À apprendre"), rows: shown.filter((g) => !g.learned) }, { label: t("Déjà apprises"), rows: shown.filter((g) => g.learned) }];
  const chip = (on: boolean) => cn("h-11 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent text-accent-foreground" : "border-border-strong bg-surface text-text hover:bg-surface-muted");
  return (
    <>
      {guides.length > 5 || cats.length > 1 ? (
        <div className="mb-6 space-y-3">
          <div className="relative max-w-xl">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Chercher une fiche")} aria-label={t("Chercher une fiche")} className="h-12 pl-11 text-base" />
          </div>
          {cats.length > 1 ? (
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]" role="group" aria-label={t("Catégories")}>
              <button type="button" className={chip(!cat)} aria-pressed={!cat} onClick={() => setCat(null)}>{t("Tout")}</button>
              {cats.map((c) => <button key={c} type="button" className={chip(cat === c)} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</button>)}
            </div>
          ) : null}
        </div>
      ) : null}
      {!shown.length ? <p className="py-12 text-center text-muted">{t("Aucune fiche trouvée.")}</p> : null}
      <div className="space-y-10">
        {groups.filter((g) => g.rows.length).map((g) => (
          <section key={g.label ?? "all"}>
            {g.label ? <h2 className="mb-4 text-lg font-semibold">{g.label} <span className="font-normal text-muted">{g.rows.length}</span></h2> : null}
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {g.rows.map((x) => (
                <li key={x.id}>
                  <Link href={`${base}/${x.id}`} className="group block h-full overflow-hidden rounded-2xl border border-border bg-surface transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <span className="relative flex aspect-video items-center justify-center overflow-hidden bg-surface-muted">
                      {/* Image privée de l'entreprise : next/image ne peut pas la lire. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {x.posterId ? <img src={fileUrl(x.posterId, access)} alt="" loading="lazy" className="size-full object-cover" /> : <GraduationCap className="size-10 text-muted" strokeWidth={1.5} aria-hidden="true" />}
                      {x.videoId ? <span className="absolute inset-0 m-auto flex size-14 items-center justify-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-105 motion-reduce:transform-none"><Play className="ml-1 size-6 fill-current" aria-hidden="true" /></span> : null}
                      {x.videoId && x.videoSeconds ? <span className="absolute right-2 bottom-2 rounded-md bg-black/75 px-1.5 py-0.5 text-sm font-medium text-white tabular-nums">{clock(x.videoSeconds)}</span> : null}
                    </span>
                    <span className="block p-4">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-lg leading-snug font-semibold break-words">{x.title}</span>
                        {!x.published ? <Badge>{t("Brouillon")}</Badge> : !manager && x.learned ? <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-4" aria-hidden="true" /><span className="sr-only">{t("Apprise")}</span></span> : !manager && x.before ? <Badge tone="warning">{t("Modifiée")}</Badge> : null}
                      </span>
                      <span className="mt-1 block text-sm text-muted">{[x.category, x.steps ? t(x.steps > 1 ? "{n} étapes" : "1 étape", { n: x.steps }) : null].filter(Boolean).join(" · ")}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
