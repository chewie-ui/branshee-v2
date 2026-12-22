"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Pin, Plus, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { VisibleApp } from "@/server/apps";
import { AppTile } from "@/components/apps/app-tile";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { setAppOrder, setAppPinned, setFavoriteApp } from "@/server/actions/apps";
import { useT } from "@/components/app-locale";
import type { T } from "@/lib/i18n/app";

const tagOf = (app: VisibleApp, t: T) => (app.status === "soon" ? t("Bientôt") : null);

/**
 * Accueil Skydev : les apps de l'entreprise en grandes icônes (comme un écran de téléphone),
 * puis la tuile « App store » pour en ajouter d'autres. Le responsable peut ranger son accueil.
 */
/** Une app = une grande icône et son nom, comme sur un téléphone. */
const TILE = "group flex w-full flex-col items-center gap-2.5 rounded-2xl py-1 text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

export function AppHome({ apps, canEdit, badges = {}, afterApps, footer, focus }: { badges?: Record<string, number>; focus?: string[]; apps: VisibleApp[]; canEdit: boolean; afterApps?: ReactNode; footer?: ReactNode }) {
  const router = useRouter();
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  // Retrait immédiat à l'écran : la tuile disparaît au clic, l'enregistrement suit en arrière-plan.
  const [removed, setRemoved] = useState<string[]>([]);
  const pinnedRaw = apps.filter((a) => a.pinned && !removed.includes(a.id));
  // Glisser-déposer (mode « Modifier l'accueil ») : ordre local pendant le geste, enregistré au relâchement.
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const startOrder = useRef<string[]>([]);
  const pinned = order ? [...order.map((id) => pinnedRaw.find((a) => a.id === id)).filter((a): a is VisibleApp => !!a), ...pinnedRaw.filter((a) => !order.includes(a.id))] : pinnedRaw;
  const saveOrder = (ids: string[]) => {
    if (ids.join() === pinnedRaw.map((a) => a.id).join()) return setOrder(null);
    start(async () => {
      await setAppOrder(ids);
      router.refresh();
    });
  };
  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (!editing || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    startOrder.current = pinned.map((a) => a.id as string);
    setOrder(startOrder.current);
    setDragId(id);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId) return;
    const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-app-id]")?.dataset.appId;
    if (!over || over === dragId) return;
    setOrder((cur) => {
      const list = [...(cur ?? startOrder.current)];
      const from = list.indexOf(dragId), to = list.indexOf(over);
      if (from < 0 || to < 0) return cur;
      list.splice(from, 1);
      list.splice(to, 0, dragId);
      return list;
    });
  };
  const onPointerUp = () => {
    if (!dragId) return;
    setDragId(null);
    if (order) saveOrder(order);
  };
  // Déplacement en douceur (FLIP) : on retient la position de chaque tuile, et quand l'ordre change,
  // chaque voisine repart de son ancienne place et glisse vers la nouvelle. La tuile tenue sous le doigt
  // n'est pas animée : elle doit suivre le geste sans retard.
  const gridRef = useRef<HTMLUListElement>(null);
  const tileRects = useRef(new Map<string, DOMRect>());
  const tileAnims = useRef(new Map<string, Animation>());
  useLayoutEffect(() => {
    const root = gridRef.current;
    if (!root) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const next = new Map<string, DOMRect>();
    for (const el of root.querySelectorAll<HTMLElement>("[data-app-id]")) {
      const id = el.dataset.appId;
      if (!id) continue;
      const now = el.getBoundingClientRect();
      const before = tileRects.current.get(id);
      next.set(id, now);
      if (!before || calm || id === dragId) continue;
      const dx = before.left - now.left, dy = before.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      tileAnims.current.get(id)?.cancel();
      tileAnims.current.set(id, el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }));
    }
    tileRects.current = next;
  });

  // Clavier : flèches gauche / droite sur une app en mode édition.
  const moveBy = (id: string, delta: number) => {
    const list: string[] = pinned.map((a) => a.id);
    const i = list.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    list.splice(i, 1);
    list.splice(j, 0, id);
    setOrder(list);
    saveOrder(list);
  };
  const others = apps.filter((a) => !a.pinned);
  // Nouveau venu : seules les apps utiles pour démarrer, le reste derrière « Afficher tout » (choix retenu sur cet appareil).
  const [all, setAll] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => { try { if (localStorage.getItem("sky-home-all") === "1") setAll(true); } catch {} }); }, []);
  const focused = !!focus && !all && !editing;
  const shown = focused ? pinned.filter((a) => focus!.includes(a.id)) : pinned;
  const favToggle = (id: string, fav: boolean) => {
    setBusy(id);
    start(async () => {
      await setFavoriteApp(id, fav);
      setBusy(null);
      router.refresh();
    });
  };
  const toggle = (id: string, pin: boolean) => {
    if (!pin) {
      setRemoved((r) => [...r, id]);
      start(async () => {
        // En cas d'échec, la tuile revient : on ne laisse pas croire qu'elle est retirée.
        const ok = await setAppPinned(id, false).then((r) => (r as { ok?: boolean } | undefined)?.ok !== false).catch(() => false);
        if (!ok) setRemoved((r) => r.filter((x) => x !== id));
        router.refresh();
      });
      return;
    }
    setBusy(id);
    start(async () => {
      await setAppPinned(id, pin);
      setBusy(null);
      router.refresh();
    });
  };

  const tile = (app: VisibleApp) => {
    const tag = tagOf(app, t), n = badges[app.id] ?? 0;
    return (
      <>
        <span className="relative transition-transform duration-150 group-hover:scale-[1.04] motion-reduce:transform-none">
          <AppTile id={app.id} icon={app.icon} size="lg" />
          {n && !editing ? <span className="absolute -top-2 -right-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-white px-2 text-base font-bold text-zinc-900 shadow-md ring-1 ring-black/5" aria-label={t("{n} en attente", { n })}>{n > 99 ? "99+" : n}</span> : null}
        </span>
        <span className="line-clamp-2 max-w-full text-base leading-tight font-semibold break-words text-text">{app.name}</span>
        {tag ? <span className="-mt-1.5 text-sm text-muted">{tag}</span> : null}
        {editing && canEdit && app.hiddenFor?.length ? <LockNote app={app} t={t} /> : null}
      </>
    );
  };

  return (
    <div>
      <ul ref={gridRef} className="grid grid-cols-3 gap-x-2 gap-y-7 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-6 lg:gap-y-10">
        {shown.map((app) => {
          const removable = editing && app.id !== "reglages";
          return (
            <li
              key={app.id}
              data-app-id={app.id}
              className={cn("group/tile relative transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none", editing && "touch-none select-none", dragId === app.id && "z-10 scale-105 opacity-80")}
              onPointerDown={(e) => onPointerDown(e, app.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {editing ? (
                <div
                  tabIndex={0}
                  role="button"
                  aria-roledescription={t("app déplaçable")}
                  aria-label={t("{app} : glissez, ou flèches gauche et droite pour déplacer", { app: app.name })}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); moveBy(app.id, -1); }
                    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); moveBy(app.id, 1); }
                  }}
                  className={cn(TILE, "cursor-grab border-border", dragId === app.id && "cursor-grabbing")}
                >
                {tile(app)}
                </div>
              ) : (
              <Link href={app.href} className={TILE}>{tile(app)}</Link>
              )}
              {/* Épingler : l'app reste à portée de clic dans le menu de RDV (« Raccourcis »). */}
              {removable ? (
                <button type="button" onClick={() => favToggle(app.id, !app.fav)} disabled={busy === app.id} aria-pressed={app.fav} aria-label={app.fav ? t("Désépingler {app}", { app: app.name }) : t("Épingler {app} en premier", { app: app.name })} className={cn("absolute top-0 right-1/2 mr-8 flex size-9 items-center justify-center rounded-full border shadow-sm disabled:opacity-50 sm:mr-9", app.fav ? "border-accent bg-accent text-accent-foreground" : "border-border bg-surface text-muted")}>
                  <Pin className={cn("size-4", app.fav && "fill-current")} aria-hidden="true" />
                </button>
              ) : null}
              {removable ? (
                <button type="button" onClick={() => toggle(app.id, false)} disabled={busy === app.id} aria-label={t("Retirer {app} de l'accueil", { app: app.name })} className="absolute top-0 left-1/2 ml-8 flex size-9 items-center justify-center rounded-full border border-border bg-surface text-danger shadow-sm hover:bg-danger-soft disabled:opacity-50 sm:ml-9">
                  <Minus className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </li>
          );
        })}
        {canEdit ? <li>
          <Link href="/app/apps" className={TILE}>
            <span className="flex size-[5.75rem] items-center justify-center rounded-[25px] border-2 border-dashed border-border-strong text-muted transition-transform duration-150 group-hover:scale-[1.04] motion-reduce:transform-none sm:size-24 sm:rounded-[26px] lg:size-[6.5rem] lg:rounded-[28px]"><Plus className="size-10" strokeWidth={1.75} aria-hidden="true" /></span>
            <span className="text-base font-semibold text-muted">{t("Ajouter")}</span>
          </Link>
        </li> : null}
      </ul>

      {focus && !editing ? (
        <p className="mt-8 text-center text-sm text-muted">
          {focused ? "On commence simple. Vos autres apps et les réglages sont rangés ici : " : ""}
          <button type="button" onClick={() => { const v = !all; setAll(v); try { localStorage.setItem("sky-home-all", v ? "1" : "0"); } catch {} }} className="min-h-11 font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {focused ? `Afficher tout (${pinned.length} apps)` : "N'afficher que l'essentiel"}
          </button>
        </p>
      ) : null}
      {editing ? <p className="mt-6 text-center text-sm text-muted">{t("Glissez les apps pour changer leur ordre. Le « − » les retire de l'accueil.")}</p> : null}
      {canEdit ? (
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
          <Button variant={editing ? "primary" : "ghost"} icon={editing ? undefined : <SlidersHorizontal className="size-4" aria-hidden="true" />} onClick={() => { setEditing((v) => !v); setOrder(null); }} aria-pressed={editing}>
            {editing ? t("Terminé") : t("Modifier l'accueil")}
          </Button>
          {editing ? <ButtonLink href="/app/demarrer" variant="ghost">{t("Refaire le questionnaire")}</ButtonLink> : null}
        </div>
      ) : null}
      {afterApps && !focused ? <div className="mt-12">{afterApps}</div> : null}
      {focused ? null : footer}

    </div>
  );
}

/** Pendant « Modifier l'accueil » : qui, dans l'équipe, ne voit pas cette app. */
function LockNote({ app, t }: { app: VisibleApp; t: (s: string, v?: Record<string, string | number>) => string }) {
  const label = (app.adminOnly ? t("Réservée à l'admin") : t("Pas visible pour : {grades}", { grades: (app.hiddenFor ?? []).join(", ") })) + (app.openTo?.length ? ` · ${t("ouverte à {names}", { names: app.openTo.join(", ") })}` : "");
  return <span className="-mt-1 flex items-center gap-1 text-sm text-warning"><ShieldCheck className="size-4 shrink-0" aria-hidden="true" /><span className="line-clamp-2">{label}</span></span>;
}
