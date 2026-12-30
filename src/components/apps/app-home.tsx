"use client";

import { NotifBadge } from "@/components/ui/notif-badge";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Minus, Pin, PinOff, Plus, ShieldCheck, SlidersHorizontal, Trash2 } from "lucide-react";
import type { VisibleApp } from "@/server/apps";
import { AppContextMenu, AppMenuItems, menuKeys, type AppMenuItem } from "@/components/apps/app-menu";
import { AppTile } from "@/components/apps/app-tile";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { useLongPress } from "@/components/apps/use-long-press";
import { useTileDrag } from "@/components/apps/use-tile-drag";
import { APP_NEEDS } from "@/lib/apps";
import { cn } from "@/lib/cn";
import { setAppAdminOnly, setAppOrder, setAppPinned, setFavoriteApp } from "@/server/actions/apps";
import { useT } from "@/components/app-locale";
import type { T } from "@/lib/i18n/app";

const tagOf = (app: VisibleApp, t: T) => (app.status === "soon" ? t("Bientôt") : null);

/**
 * Accueil Skydev : les applications de l'entreprise en grandes icônes (comme un écran de téléphone),
 * puis la tuile « App store » pour en ajouter d'autres. Le responsable peut ranger son accueil.
 */
/** Une application = une grande icône et son nom, comme sur un téléphone. */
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
  const [order, setOrder] = useState<string[] | null>(null);
  const pinned = order ? [...order.map((id) => pinnedRaw.find((a) => a.id === id)).filter((a): a is VisibleApp => !!a), ...pinnedRaw.filter((a) => !order.includes(a.id))] : pinnedRaw;
  const saveOrder = (ids: string[]) => {
    if (ids.join() === pinnedRaw.map((a) => a.id).join()) return setOrder(null);
    setOrder(ids);
    start(async () => { await setAppOrder(ids); });
  };
  const gridRef = useRef<HTMLUListElement>(null);
  const { onPointerDown, dragId } = useTileDrag(gridRef, editing, pinned.map((a) => a.id).join(), saveOrder);

  // Clavier : flèches gauche / droite sur une application en mode édition.
  const moveBy = (id: string, delta: number) => {
    const list: string[] = pinned.map((a) => a.id);
    const i = list.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    list.splice(i, 1);
    list.splice(j, 0, id);
    saveOrder(list);
  };
  const others = apps.filter((a) => !a.pinned);
  // Nouveau venu : seules les applications utiles pour démarrer, le reste derrière « Afficher tout » (choix retenu sur cet appareil).
  const [all, setAll] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => { try { if (localStorage.getItem("sky-home-all") === "1") setAll(true); } catch {} }); }, []);
  const focused = !!focus && !all && !editing;
  const shown = focused ? pinned.filter((a) => focus!.includes(a.id)) : pinned;
  // Épingler sur l'accueil : l'épingle change au clic, l'application glisse en tête dès que c'est enregistré.
  const [note, setNote] = useState<string | null>(null);
  const [favs, setFavs] = useState<Record<string, boolean>>({});
  const favToggle = (id: string, fav: boolean) => {
    setBusy(id);
    setNote(null);
    setFavs((f) => ({ ...f, [id]: fav }));
    start(async () => {
      const r = await setFavoriteApp(id, fav).catch(() => ({ ok: false as const }));
      if (r.ok) setOrder(null);
      else { setFavs((f) => ({ ...f, [id]: !fav })); setNote(t("L'application n'a pas été épinglée. Réessayez.")); }
      setBusy(null);
      router.refresh();
    });
  };
  // Retrait : la tuile part tout de suite, et revient avec l'explication si le serveur refuse.
  const [both, setBoth] = useState<{ app: VisibleApp; with: VisibleApp[] } | null>(null);
  const remove = (gone: VisibleApp[]) => {
    const list = gone.map((a) => a.id as string);
    setBoth(null);
    setNote(null);
    setRemoved((r) => [...r, ...list]);
    start(async () => {
      const r = await setAppPinned(list[0]!, false, list.length > 1).catch(() => ({ ok: false as const, error: t("Pas de connexion : l'application n'a pas été retirée.") }));
      if (!r.ok) { setRemoved((x) => x.filter((i) => !list.includes(i))); setNote(r.error ?? null); }
    });
  };
  const askRemove = (app: VisibleApp) => {
    const needing = pinned.filter((a) => APP_NEEDS[a.id]?.includes(app.id));
    if (needing.length) setBoth({ app, with: needing });
    else remove([app]);
  };

  // Au doigt, un appui long sur une application propose de l'épingler (pas de survol sur téléphone).
  const [held, setHeld] = useState<string | null>(null);
  const press = useLongPress(setHeld);
  // À la souris, le clic droit ouvre le même choix à côté du pointeur (Maj + clic droit : menu du navigateur).
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuApp = menu ? pinned.find((a) => a.id === menu.id) : undefined;
  const openMenu = (e: React.MouseEvent<HTMLElement>, id: string) => {
    if (e.shiftKey) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect(), keyboard = !e.clientX && !e.clientY;
    setMenu({ id, x: keyboard ? r.left + r.width / 2 : e.clientX, y: keyboard ? r.top + r.height / 2 : e.clientY });
  };
  const [only, setOnly] = useState<Record<string, boolean>>({});
  const isReserved = (app: VisibleApp) => only[app.id] ?? !!app.reserved;
  const reserve = (app: VisibleApp, on: boolean) => {
    setNote(null);
    setOnly((o) => ({ ...o, [app.id]: on }));
    start(async () => {
      const r = await setAppAdminOnly(app.id, on).catch(() => ({ ok: false as const, error: t("Pas de connexion : l'accès n'a pas changé.") }));
      if (!r.ok) { setOnly((o) => ({ ...o, [app.id]: !on })); setNote(r.error); }
      router.refresh();
    });
  };
  const choices = (app: VisibleApp): AppMenuItem[] => {
    const fav = favs[app.id] ?? app.fav;
    return [
      { id: "tab", label: t("Ouvrir dans un nouvel onglet"), icon: ExternalLink, href: app.href },
      { id: "pin", label: fav ? t("Désépingler") : t("Épingler en premier"), icon: fav ? PinOff : Pin, onSelect: () => favToggle(app.id, !fav) },
      ...(canEdit
        ? [
            { id: "admin", label: t("Réserver aux administrateurs"), icon: ShieldCheck, checked: isReserved(app), onSelect: () => reserve(app, !isReserved(app)), separated: true },
            { id: "edit", label: t("Modifier l'accueil"), icon: SlidersHorizontal, onSelect: () => { setOrder(null); setEditing(true); } },
            { id: "del", label: t("Supprimer"), icon: Trash2, danger: true, separated: true, onSelect: () => setBoth({ app, with: pinned.filter((a) => APP_NEEDS[a.id]?.includes(app.id)) }) },
          ]
        : []),
    ];
  };
  const heldApp = held ? pinned.find((a) => a.id === held) : undefined;

  const withMenu = (id: string) => {
    const p = press(id);
    return { ...p, onContextMenu: (e: React.MouseEvent<HTMLElement>) => { p.onContextMenu(e); if (!e.defaultPrevented) openMenu(e, id); } };
  };

  const tile = (app: VisibleApp) => {
    const tag = tagOf(app, t), n = badges[app.id] ?? 0;
    return (
      <>
        <span className={cn("relative transition-transform duration-150 motion-reduce:transform-none", !editing && "group-hover:scale-[1.04]")}>
          <AppTile id={app.id} icon={app.icon} size="lg" />
          {n && !editing ? <NotifBadge n={n} size="lg" className="absolute -top-2 -right-2 ring-[3px] ring-background" label={t("{n} en attente", { n })} /> : null}
        </span>
        <span className="line-clamp-2 max-w-full text-base leading-tight font-semibold break-words text-text">{app.name}</span>
        {isReserved(app) && canEdit && !editing ? <span className="-mt-1.5 flex items-center gap-1 text-sm text-muted"><ShieldCheck className="size-4 shrink-0" aria-hidden="true" />{t("Administrateurs")}</span> : null}
        {tag ? <span className="-mt-1.5 text-sm text-muted">{tag}</span> : null}
        {editing && canEdit && app.hiddenFor?.length ? <LockNote app={app} t={t} /> : null}
      </>
    );
  };

  return (
    <div>
      <ul ref={gridRef} data-app-grid className="relative grid grid-cols-3 gap-x-2 gap-y-7 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-6 lg:gap-y-10 xl:grid-cols-7">
        {shown.map((app) => {
          const removable = editing && app.id !== "reglages", fav = favs[app.id] ?? app.fav;
          return (
            <li
              key={app.id}
              data-app-id={app.id}
              className={cn("group/tile relative select-none [-webkit-touch-callout:none]", editing && "touch-pan-y", dragId === app.id && "z-10")}
              {...(editing ? { onPointerDown: (e: React.PointerEvent<HTMLLIElement>) => onPointerDown(e, app.id), onContextMenu: (e: React.MouseEvent) => e.preventDefault() } : app.id !== "reglages" ? withMenu(app.id) : {})}
            >
              {editing ? (
                <div
                  tabIndex={0}
                  role="button"
                  aria-roledescription={t("application déplaçable")}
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
              <Link href={app.href} draggable={false} className={TILE}>{tile(app)}</Link>
              )}
              {/* Épingler : l'application passe en tête de l'accueil (et dans les « Raccourcis » de Rendez-vous si la personne les affiche).
                  À la souris, l'épingle apparaît au survol ; elle reste visible sur une application déjà épinglée. */}
              {app.id !== "reglages" ? (
                <button
                  type="button"
                  onClick={() => favToggle(app.id, !fav)}
                  disabled={busy === app.id}
                  aria-pressed={fav}
                  aria-label={fav ? t("Désépingler {app}", { app: app.name }) : t("Épingler {app} en premier", { app: app.name })}
                  title={fav ? t("Désépingler") : t("Épingler en premier")}
                  className={cn(
                    "absolute -top-1 right-1/2 mr-8 hidden size-9 cursor-pointer items-center justify-center rounded-full shadow-md ring-1 ring-black/5 transition duration-150 hover:scale-110 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transform-none lg:[@media(hover:hover)]:flex",
                    fav ? "bg-accent text-accent-foreground" : "bg-white text-zinc-700 hover:text-zinc-950",
                    !editing && !fav && "opacity-0 group-hover/tile:opacity-100",
                  )}
                >
                  <Pin className={cn("size-4", fav && "fill-current")} aria-hidden="true" />
                </button>
              ) : null}
              {removable ? (
                <button type="button" onClick={() => askRemove(app)} disabled={busy === app.id} aria-label={t("Retirer {app} de l'accueil", { app: app.name })} className="absolute top-0 left-1/2 ml-8 flex size-9 items-center justify-center rounded-full border border-border bg-surface text-danger shadow-sm hover:bg-danger-soft disabled:opacity-50 sm:ml-9">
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

      {heldApp ? (
        <AppSheet
          app={heldApp}
          // Au doigt, pas de « nouvel onglet » : dans l'application installée, il sortirait de Skydev.
          items={choices(heldApp).filter((i) => i.id !== "tab")}
          onClose={() => setHeld(null)}
        />
      ) : null}

      {menu && menuApp && !editing ? <AppContextMenu key={`${menu.id}-${menu.x}-${menu.y}`} label={menuApp.name} x={menu.x} y={menu.y} items={choices(menuApp)} onClose={() => setMenu(null)} /> : null}

      {focus && !editing ? (
        <p className="mt-8 text-center text-sm text-muted">
          {focused ? "Votre accueil affiche l'essentiel. Vos autres applications et les réglages se trouvent ici : " : ""}
          <button type="button" onClick={() => { const v = !all; setAll(v); try { localStorage.setItem("sky-home-all", v ? "1" : "0"); } catch {} }} className="min-h-11 font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {focused ? `Afficher tout (${pinned.length} apps)` : "N'afficher que l'essentiel"}
          </button>
        </p>
      ) : null}
      {note ? <p role="alert" className="mt-6 text-center text-base font-medium text-danger">{note}</p> : null}
      {both ? (
        <ConfirmDialog
          open
          title={both.with.length ? t("Retirer {app} et {autres} ?", { app: both.app.name, autres: both.with.map((a) => a.name).join(", ") }) : t("Supprimer {app} ?", { app: both.app.name })}
          confirmLabel={both.with.length ? t("Retirer les deux") : t("Supprimer")}
          danger={!both.with.length}
          onCancel={() => setBoth(null)}
          onConfirm={() => remove([both.app, ...both.with])}
        >
          {both.with.length ? t("{autres} ne peut pas fonctionner sans {app}. Vos données sont conservées : vous les retrouverez en ajoutant de nouveau les applications.", { app: both.app.name, autres: both.with.map((a) => a.name).join(", ") }) : t("L'application disparaît de l'accueil pour toute l'équipe. Vos données sont conservées : vous les retrouverez en l'ajoutant de nouveau.")}
        </ConfirmDialog>
      ) : null}
      {editing ? <p className="mt-6 text-center text-sm text-muted">{t("Glissez les applications pour changer leur ordre. Le « − » les retire de l'accueil.")}</p> : null}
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

/** Appui long sur une application : ses choix s'ouvrent en bas de l'écran, sous le pouce. */
function AppSheet({ app, items, onClose }: { app: VisibleApp; items: AppMenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  // Le doigt qui vient d'ouvrir se relâche au-dessus : ce clic-là ne compte pas, il faut un nouvel appui.
  const armed = useRef(false);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <div onPointerDownCapture={() => { armed.current = true; }} onClickCapture={(e) => { if (!armed.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } }}>
      <div className="fixed inset-0 z-50 touch-none bg-black/40" onClick={onClose} aria-hidden="true" />
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={app.name} className="fixed inset-x-3 bottom-[max(0.75rem,var(--bottom-edge))] z-50 mx-auto max-w-md rounded-2xl border border-border-strong bg-surface p-2 text-text shadow-xl outline-none! select-none">
        <div className="flex items-center gap-3 px-3 pt-2 pb-3">
          <AppTile id={app.id} icon={app.icon} size="sm" />
          <p className="min-w-0 text-lg leading-tight font-semibold break-words">{app.name}</p>
        </div>
        <div role="menu" aria-label={app.name} onKeyDown={menuKeys}><AppMenuItems items={items} large onDone={onClose} /></div>
      </div>
    </div>
  );
}

/** Pendant « Modifier l'accueil » : qui, dans l'équipe, ne voit pas cette application. */
function LockNote({ app, t }: { app: VisibleApp; t: (s: string, v?: Record<string, string | number>) => string }) {
  const label = (app.adminOnly ? t("Réservée à l'admin") : t("Pas visible pour : {grades}", { grades: (app.hiddenFor ?? []).join(", ") })) + (app.openTo?.length ? ` · ${t("ouverte à {names}", { names: app.openTo.join(", ") })}` : "");
  return <span className="-mt-1 flex items-center gap-1 text-sm text-warning"><ShieldCheck className="size-4 shrink-0" aria-hidden="true" /><span className="line-clamp-2">{label}</span></span>;
}
