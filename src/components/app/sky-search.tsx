"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import type { CreateItem } from "@/components/app/sky-nav";
import { AppTile } from "@/components/apps/app-tile";
import type { AppIcon as AppIconName } from "@/lib/apps";
import { cn } from "@/lib/cn";
import { searchBusiness, type SearchHit } from "@/server/actions/search";

type SearchApp = { id: string; name: string; icon: AppIconName; href: string; pinned?: boolean; fav?: boolean; nav: { href: string; label: string; soon?: boolean; tabs?: { href: string; label: string }[] }[] };
type Row = { key: string; href: string; label: string; sub: string | null; app: string; icon: AppIconName };
type Group = { title: string; rows: Row[] };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const HIT: Record<SearchHit["kind"], { app: string; icon: AppIconName }> = { client: { app: "clients", icon: "contacts" }, invoice: { app: "compta", icon: "file" }, quote: { app: "compta", icon: "signature" }, credit: { app: "compta", icon: "file" } };

/** Ce qu'on propose pour un texte : les pages tout de suite, les clients et factures dès que le serveur répond. */
function useSuggestions(q: string, apps: SearchApp[], create: CreateItem[]) {
  const t = useT();
  const [hits, setHits] = useState<{ q: string; rows: SearchHit[] }>({ q: "", rows: [] });
  const k = q.trim();
  useEffect(() => {
    if (k.length < 2) return;
    let live = true;
    const id = setTimeout(() => { void searchBusiness(k).then((rows) => { if (live) setHits({ q: k, rows }); }).catch(() => {}); }, 160);
    return () => { live = false; clearTimeout(id); };
  }, [k]);
  const pages = useMemo<Row[]>(() => {
    const on = apps.filter((a) => a.pinned !== false);
    const list: Row[] = [
      ...on.map((a) => ({ key: a.id, href: a.href, label: a.name, sub: null, app: a.id, icon: a.icon })),
      ...on.flatMap((a) => a.nav.flatMap((n) => (n.soon ? [] : n.tabs?.length ? n.tabs : [n])).map((n) => ({ key: `${a.id}:${n.href}`, href: n.href, label: t(n.label), sub: a.name, app: a.id, icon: a.icon }))),
      { key: "abonnement", href: "/app/reglages/abonnement", label: t("Abonnement"), sub: t("Réglages"), app: "reglages", icon: "card" },
      { key: "menu", href: "/app/menu", label: t("Menu et réglages"), sub: null, app: "reglages", icon: "settings" },
      { key: "espace-client", href: "/espace-client", label: t("Mon espace client"), sub: t("Mes rendez-vous en tant que client"), app: "rdv", icon: "calendar" },
    ];
    const seen = new Set<string>();
    return list.filter((e) => !seen.has(e.href) && !!seen.add(e.href));
  }, [apps, t]);
  return useMemo<{ groups: Group[]; waiting: boolean }>(() => {
    const doing = (c: CreateItem): Row => ({ key: `+${c.href}`, href: c.href, label: c.label, sub: null, app: c.app, icon: c.icon });
    if (!k) return { waiting: false, groups: [{ title: t("Créer"), rows: create.slice(0, 3).map(doing) }, { title: t("Vos applications"), rows: pages.filter((p) => !p.sub && p.key !== "menu").slice(0, 5) }].filter((g) => g.rows.length) };
    const n = norm(k), at = (s: string) => { const v = norm(s); return v.startsWith(n) ? 0 : v.includes(` ${n}`) ? 1 : v.includes(n) ? 2 : 9; };
    const found = pages.map((p) => ({ p, r: Math.min(at(p.label), p.sub ? at(p.sub) + 3 : 9) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r).slice(0, 5).map((x) => x.p);
    const rows = hits.q === k ? hits.rows : hits.rows.filter((h) => norm(`${h.label} ${h.sub}`).includes(n));
    const of = (kinds: SearchHit["kind"][]) => rows.filter((h) => kinds.includes(h.kind)).map((h) => ({ key: h.href, href: h.href, label: h.label, sub: h.sub, ...HIT[h.kind] }));
    return {
      waiting: k.length > 1 && hits.q !== k,
      groups: [
        { title: t("Clients"), rows: of(["client"]) },
        { title: t("Factures et devis"), rows: of(["invoice", "quote", "credit"]) },
        { title: t("Créer"), rows: create.filter((c) => at(c.label) < 9).slice(0, 2).map(doing) },
        { title: t("Aller à"), rows: found },
      ].filter((g) => g.rows.length),
    };
  }, [k, hits, pages, create, t]);
}

/** Champ + propositions. `full` : plein écran (téléphone) ; sinon la liste s'ouvre sous le champ. */
function SearchBox({ apps, create, full, onClose, inputRef }: { apps: SearchApp[]; create: CreateItem[]; full?: boolean; onClose?: () => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!!full);
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { groups, waiting } = useSuggestions(q, apps, create);
  const flat = groups.flatMap((g) => g.rows);
  const cur = Math.min(sel, Math.max(0, flat.length - 1));
  useEffect(() => {
    if (full || !open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open, full]);
  useEffect(() => { if (open) box.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [cur, open]);
  const close = () => { setQ(""); setSel(0); setOpen(false); inputRef.current?.blur(); onClose?.(); };
  const go = (r?: Row) => { if (!r) return; close(); if (r.href === "/app/aide") window.dispatchEvent(new Event("sky-assistance")); else if (r.href.startsWith("/espace-client")) window.location.assign(r.href); else router.push(r.href); };
  const id = full ? "sk-full" : "sk";
  const list = (
    <div id={`${id}-list`} role="listbox" aria-label={t("Propositions")} className={cn("overflow-y-auto overscroll-contain p-2", full ? "flex-1 pb-[max(1rem,var(--bottom-edge))]" : "max-h-[min(70dvh,34rem)]")}>
      {groups.map((g) => (
        <div key={g.title} role="group" aria-label={g.title} className="pb-1">
          <p className="px-3 pt-2 pb-1 text-sm font-medium text-muted" aria-hidden="true">{g.title}</p>
          {g.rows.map((r) => {
            const i = flat.indexOf(r), on = i === cur;
            return (
              <button key={r.key} id={`${id}-${i}`} type="button" role="option" aria-selected={on} tabIndex={-1} onPointerMove={() => setSel(i)} onClick={() => go(r)} className={cn("flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-1.5 text-left", on && "bg-surface-muted")}>
                <AppTile id={r.app} icon={r.icon} size="sm" />
                <span className="min-w-0 flex-1"><span className="block truncate text-base font-medium">{r.label}</span>{r.sub ? <span className="block truncate text-sm text-muted">{r.sub}</span> : null}</span>
              </button>
            );
          })}
        </div>
      ))}
      {!flat.length ? <p role="status" className="px-3 py-8 text-center text-base text-muted">{waiting ? t("Recherche…") : t("Aucun résultat pour « {q} ».", { q: q.trim() })}</p> : null}
    </div>
  );
  return (
    <div ref={box} data-look="sky" className={full ? "flex h-full flex-col" : "relative w-full"}>
      <div className={cn("relative flex items-center", full && "gap-1 border-b border-border px-2 py-2")}>
        {full ? <button type="button" onClick={close} className="flex size-12 shrink-0 items-center justify-center rounded-full" aria-label={t("Fermer")}><ArrowLeft className="size-6" aria-hidden="true" /></button> : <Search className="pointer-events-none absolute left-5 size-5 text-muted" aria-hidden="true" />}
        <input
          ref={inputRef}
          value={q}
          type="text"
          role="combobox"
          enterKeyHint="go"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && flat[cur] ? `${id}-${cur}` : undefined}
          aria-label={t("Chercher un client, une facture, une page")}
          placeholder={full ? t("Client, facture, page…") : t("Chercher un client, une facture…")}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); if (q && !full) { setQ(""); setSel(0); } else close(); }
            else if (e.key === "Tab" && !full) setOpen(false);
            else if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setSel(Math.min(flat.length - 1, cur + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel(Math.max(0, cur - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); go(flat[cur]); }
          }}
          className={cn("h-12 w-full min-w-0 bg-transparent text-base text-text outline-none placeholder:text-muted", !full && "rounded-full bg-surface pr-12 pl-13 ring-1 ring-transparent transition-shadow duration-150 ring-inset hover:ring-border-strong focus:ring-2 focus:ring-accent")}
          style={full ? { outline: "none" } : { outline: "none", borderRadius: 999 }}
        />
        {q ? <button type="button" onClick={() => { setQ(""); setSel(0); inputRef.current?.focus(); }} className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:text-text", !full && "absolute right-1")} aria-label={t("Effacer")}><X className="size-5" aria-hidden="true" /></button> : null}
      </div>
      {full ? list : open ? <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-[22px] border border-border bg-surface shadow-xl">{list}</div> : null}
    </div>
  );
}

/** Barre du haut (ordinateur) : on tape directement dedans. Ctrl + K ou ⌘ K y amène le curseur. */
export function SkySearch({ apps, create }: { apps: SearchApp[]; create: CreateItem[] }) {
  const input = useRef<HTMLInputElement>(null), phone = useRef<HTMLInputElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const show = () => { if (input.current?.offsetParent) input.current.focus(); else { setFull(true); } };
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); show(); } };
    window.addEventListener("sky:switcher", show);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("sky:switcher", show); window.removeEventListener("keydown", key); };
  }, []);
  useEffect(() => { if (full) phone.current?.focus(); }, [full]);
  const t = useT();
  return (
    <>
      <div className="mx-auto hidden w-full max-w-xl lg:block"><SearchBox apps={apps} create={create} inputRef={input} /></div>
      {full ? createPortal(<div className="fixed inset-0 z-[80] bg-surface" role="dialog" aria-modal="true" aria-label={t("Chercher")}><SearchBox full apps={apps} create={create} inputRef={phone} onClose={() => setFull(false)} /></div>, document.body) : null}
    </>
  );
}
