"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, Check, CheckCheck, Hash, Plus, Trash2 } from "lucide-react";
import { NotifBadge } from "@/components/ui/notif-badge";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { cn } from "@/lib/cn";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { chatList, createChannel, deleteChannel, deleteMessage, fetchMessages, openDirect, reactToMessage, type ChatRead } from "@/server/actions/chat";
import { intlLocale } from "@/lib/i18n/app";
import { useT } from "@/components/app-locale";
import { Composer } from "./composer";
import { Message, MessageMenu, PhotoView } from "./message";
import type { Channel, ChatMessage, Member } from "./types";

const OFFLINE = "Action impossible. Vérifiez votre connexion.";

/** Messagerie d'équipe : groupes et discussions privées, en temps réel (lecture, « … écrit », réactions, fichiers). */
export function ChatApp({ initialChannels, team, me, initial, asked, canManage, notice }: { notice?: ReactNode; initialChannels: Channel[]; team: Member[]; me: string; initial: string | null; /** Discussion demandée par le lien : sur téléphone, on l'ouvre au lieu de la liste. */ asked: boolean; canManage: boolean }) {
  const t = useT();
  const [channels, setChannels] = useState(initialChannels);
  const [active, setActive] = useState<string | null>(initial);
  const [mobileList, setMobileList] = useState(!asked);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reads, setReads] = useState<ChatRead[]>([]);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newCh, setNewCh] = useState<string | null>(null);
  const [delCh, setDelCh] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [below, setBelow] = useState(false);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const since = useRef<string | null>(null);
  const near = useRef(true);
  const known = useRef(new Set<string>());
  const activeRef = useRef(active);
  const pushed = useRef(false);

  const names = new Map(team.map((m) => [m.id, m.name]));
  const nameOf = (id: string | null, author?: string | null) => (id === me ? t("Vous") : ((id ? names.get(id) : null) ?? author ?? t("Ancien membre")));
  const titleOf = (c: Channel) => (c.kind === "direct" ? (names.get(c.directKey?.split(":").find((x) => x !== me) ?? "") ?? t("Ancien membre")) : (c.name ?? t("Groupe")));
  const current = channels.find((c) => c.id === active) ?? null;
  const find = (id: string | null) => (id ? (messages.find((m) => m.id === id && !m.deleted) ?? null) : null);
  const reply = find(replyTo), menuFor = find(menu), photoFor = find(photo);

  /** La discussion est vraiment sous les yeux : page affichée, et pas la liste sur téléphone. Sinon rien n'est « vu ». */
  const seen = useCallback(() => document.visibilityState === "visible" && !!list.current && list.current.offsetParent !== null, []);
  const scrollDown = useCallback(() => { near.current = true; requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight })); }, []);
  const load = useCallback(async (id: string, fresh: boolean) => {
    const r = await fetchMessages(id, fresh ? null : since.current, { changes: true, seen: seen() }).catch(() => null);
    if (activeRef.current !== id) return;
    if (!r?.ok) { if (fresh) { setLoading(false); setError(OFFLINE); } return; }
    since.current = r.now;
    if (fresh) known.current = new Set();
    const added = r.messages.filter((m) => !known.current.has(m.id));
    added.forEach((m) => known.current.add(m.id));
    setReads(r.reads);
    if (fresh) setMessages(r.messages);
    else if (r.messages.length) setMessages((old) => {
      const byId = new Map(old.map((m) => [m.id, m]));
      r.messages.forEach((m) => byId.set(m.id, m));
      return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
    if (added.length) {
      setTyping((x) => (added.some((m) => m.memberId && x[m.memberId]) ? Object.fromEntries(Object.entries(x).filter(([k]) => !added.some((m) => m.memberId === k))) : x));
      // On ne déplace pas quelqu'un qui relit plus haut.
      if (fresh || near.current || added.some((m) => m.memberId === me)) scrollDown();
      else setBelow(true);
    }
    setLoading(false);
  }, [me, scrollDown, seen]);
  const refreshList = useCallback(async () => {
    const cs = await chatList().catch(() => null);
    if (cs) setChannels(cs.map((c) => (c.id === activeRef.current && seen() ? { ...c, unread: 0 } : c)));
  }, [seen]);
  useEffect(() => { activeRef.current = active; }, [active]);

  // Temps réel : le serveur dit ce qui a bougé ; on relit seulement ce qu'il faut.
  // Sans flux (connexion coupée), un rafraîchissement lent prend le relais.
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/chat/stream");
    es.onopen = () => { setLive(true); if (activeRef.current) void load(activeRef.current, false); void refreshList(); };
    es.onerror = () => setLive(false);
    es.onmessage = (ev) => {
      let e: { c?: string; k?: string; w?: string; at?: string };
      try { e = JSON.parse(ev.data) as typeof e; } catch { return; }
      const here = !!e.c && e.c === activeRef.current;
      if (e.k) {
        const { w, at } = e;
        if (!here || !w || w === me) return;
        if (e.k === "typing") setTyping((x) => ({ ...x, [w]: Date.now() }));
        else if (e.k === "read" && at) setReads((x) => [...x.filter((r) => r.memberId !== w), { memberId: w, at }]);
        return;
      }
      if (here) void load(e.c!, false);
      if (!here || !seen()) void refreshList();
    };
    return () => es.close();
  }, [load, refreshList, seen, me]);
  // « … écrit » s'efface quand la personne s'arrête.
  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const timer = setTimeout(() => setTyping((x) => Object.fromEntries(Object.entries(x).filter(([, at]) => Date.now() - at < 5000))), 1000);
    return () => clearTimeout(timer);
  }, [typing]);
  useEffect(() => {
    if (!active) return;
    since.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rien ne change avant la réponse du serveur
    void load(active, true).then(refreshList);
  }, [active, load, refreshList]);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(active, false); }, live ? 30_000 : 4000);
    return () => clearInterval(timer);
  }, [active, load, live]);
  // Retour sur la page, ou de la liste à la discussion : ce qui attendait devient « vu ».
  useEffect(() => {
    const back = () => { if (activeRef.current && seen()) void load(activeRef.current, false).then(refreshList); };
    document.addEventListener("visibilitychange", back);
    if (!mobileList) { back(); scrollDown(); }
    return () => document.removeEventListener("visibilitychange", back);
  }, [mobileList, load, refreshList, seen, scrollDown]);
  useKeyboardInset();
  // Message ajouté, clavier du téléphone, bandeau, champ qui grandit : on reste en bas si on y était.
  // iPhone : à la fermeture du clavier, la page reste parfois décalée. On la remet en place.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const back = () => { if (window.scrollY && window.innerHeight - vv.height < 120) window.scrollTo(0, 0); };
    vv.addEventListener("resize", back);
    return () => vv.removeEventListener("resize", back);
  }, []);
  useEffect(() => {
    const l = list.current;
    if (!l) return;
    const o = new ResizeObserver(() => { if (near.current) l.scrollTop = l.scrollHeight; });
    o.observe(l);
    o.observe(l.firstElementChild!);
    return () => o.disconnect();
  }, [active]);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refreshList(); }, live ? 60_000 : 15_000);
    return () => clearInterval(timer);
  }, [refreshList, live]);
  // Téléphone : le geste « retour » revient à la liste, pas hors de la messagerie.
  useEffect(() => {
    const pop = () => { if (!new URLSearchParams(window.location.search).has("c")) { pushed.current = false; setMobileList(true); } };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  const pick = (id: string) => {
    const url = `${window.location.pathname}?c=${id}`;
    if (mobileList && window.matchMedia("(max-width: 767px)").matches) { window.history.pushState(null, "", url); pushed.current = true; } else window.history.replaceState(null, "", url);
    if (id !== active) { activeRef.current = id; setLoading(true); setMessages([]); setReads([]); setTyping({}); setReplyTo(null); setBelow(false); near.current = true; setActive(id); }
    setMobileList(false);
    setError(null);
  };
  const toList = () => {
    if (pushed.current) return window.history.back();
    window.history.replaceState(null, "", window.location.pathname);
    setMobileList(true);
  };
  const dm = (memberId: string) => start(async () => {
    const r = await openDirect(memberId).catch(() => ({ ok: false as const, error: OFFLINE }));
    if (!r.ok || !r.id) return setError(r.ok ? OFFLINE : r.error);
    await refreshList();
    pick(r.id);
  });
  const act = (job: () => Promise<{ ok: boolean; error?: string }>) => start(async () => {
    const r = await job().catch(() => ({ ok: false, error: OFFLINE }));
    setError(r.ok ? null : (r.error ?? OFFLINE));
    if (activeRef.current) await load(activeRef.current, false);
  });
  const react = (id: string, emoji: string | null) => {
    setMenu(null);
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, reactions: [...m.reactions.filter((r) => r.memberId !== me), ...(emoji ? [{ memberId: me, emoji }] : [])] } : m)));
    act(() => reactToMessage(id, emoji));
  };
  const jump = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return setError("Ce message est plus ancien : il n'est plus affiché ici.");
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.dataset.flash = "1";
    setTimeout(() => delete el.dataset.flash, 1200);
  };
  const fmt = (iso: string) => {
    const d = new Date(iso);
    const today = new Date().toDateString() === d.toDateString();
    return new Intl.DateTimeFormat(intlLocale(t.locale), today ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
  };

  const others = team.filter((m) => m.id !== me);
  const directs = channels.filter((c) => c.kind === "direct");
  const groups = channels.filter((c) => c.kind === "channel");
  const writing = Object.keys(typing).filter((id) => names.has(id)).map((id) => names.get(id)!);
  // « Envoyé » ou « Vu » : sous mon dernier message seulement.
  const mineLast = messages.findLast((m) => m.memberId === me && !m.deleted);
  const readers = mineLast ? reads.filter((r) => names.has(r.memberId) && r.at >= mineLast.createdAt).map((r) => names.get(r.memberId)!) : [];
  const status = !readers.length ? t("Envoyé") : current?.kind === "direct" || others.length === 1 ? t("Vu") : readers.length >= others.length ? t("Vu par tout le monde") : readers.length <= 3 ? t("Vu par {noms}", { noms: readers.join(", ") }) : t("Vu par {n} personnes", { n: readers.length });

  const badge = (n: number) => (n ? <NotifBadge n={n} label={t("{n} non lus", { n })} /> : null);
  const row = (on: boolean) => cn("flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-base md:text-sm", on ? "md:bg-surface-muted md:font-semibold" : "", "hover:bg-surface-muted");
  const tile = "flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted";
  const heading = "text-sm font-semibold text-muted";

  return (
    <div data-fill data-chat-open={mobileList ? undefined : ""} className="-mx-4 grid h-[72dvh] min-h-[420px] grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden border-border bg-surface sm:mx-0 sm:my-0 sm:h-[calc(100dvh-11rem)] sm:rounded-xl sm:border sky:max-sm:-mt-4 md:grid-cols-[280px_1fr]">
      <aside className={cn("min-h-0 flex-col overflow-y-auto border-border p-3 md:border-r", mobileList ? "flex" : "hidden md:flex")} aria-label={t("Discussions")}>
        <Link href="/app" className="mb-2 hidden min-h-11 items-center gap-3 rounded-xl px-3 text-base text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sky:lg:flex"><ArrowLeft className="size-5 shrink-0" aria-hidden="true" />{t("Mes applications")}</Link>
        <div className="flex items-center justify-between pl-3">
          <h2 className={heading}>{t("Groupes")}</h2>
          <button type="button" onClick={() => setNewCh(newCh === null ? "" : null)} className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-text" aria-label={t("Nouveau groupe")} title={t("Nouveau groupe")}><Plus className="size-5" aria-hidden="true" /></button>
        </div>
        {newCh !== null ? (
          <form className="mb-2 flex gap-2 px-1" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createChannel(newCh).catch(() => ({ ok: false as const, error: OFFLINE })); if (!r.ok) return setError(r.error); setNewCh(null); await refreshList(); if (r.id) pick(r.id); }); }}>
            <label htmlFor="new-ch" className="sr-only">{t("Nom du groupe")}</label>
            <Input id="new-ch" value={newCh} onChange={(e) => setNewCh(e.target.value)} maxLength={40} autoFocus className="h-11" placeholder={t("Ex. : chantiers")} />
            <Button type="submit" className="h-11" disabled={!newCh.trim() || pending}>{t("Créer")}</Button>
          </form>
        ) : null}
        <ul>
          {groups.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => pick(c.id)} aria-current={c.id === active ? "page" : undefined} className={row(c.id === active)}>
                <span className={tile}><Hash className="size-5" aria-hidden="true" /></span><span className="min-w-0 flex-1 break-words">{titleOf(c)}</span>{badge(c.unread)}
              </button>
            </li>
          ))}
        </ul>
        <h2 className={cn(heading, "mt-5 mb-2 pl-3")}>{t("Messages privés")}</h2>
        <ul>
          {others.length === 0 ? <li className="px-3 py-2 text-sm text-muted">{t("Invitez votre équipe (application Employés) pour discuter en privé.")}</li> : null}
          {others.map((m) => {
            const c = directs.find((d) => d.directKey?.split(":").includes(m.id));
            return (
              <li key={m.id}>
                <button type="button" onClick={() => (c ? pick(c.id) : dm(m.id))} aria-current={c && c.id === active ? "page" : undefined} className={row(!!c && c.id === active)}>
                  <Avatar name={m.name} className="size-10" /><span className="min-w-0 flex-1 break-words">{m.name}</span>{badge(c?.unread ?? 0)}
                </button>
              </li>
            );
          })}
        </ul>
        {error && mobileList ? <p className="px-3 pt-3 text-sm text-danger md:hidden" role="alert">{t(error)}</p> : null}
      </aside>

      <section className={cn("min-h-0 min-w-0 flex-col", mobileList ? "hidden md:flex" : "flex")} aria-label={t("Conversation")}>
        {current ? (
          <>
            <header className="flex min-h-16 items-center gap-3 border-b border-border py-2 pr-3 pl-2 md:pl-4">
              <button type="button" onClick={toList} className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-muted md:hidden" aria-label={t("Retour aux discussions")}><ArrowLeft className="size-6" aria-hidden="true" /></button>
              {current.kind === "channel" ? <span className={tile}><Hash className="size-5" aria-hidden="true" /></span> : <Avatar name={titleOf(current)} className="size-10" />}
              <h2 className="min-w-0 flex-1 text-lg leading-tight font-semibold tracking-tight break-words">{titleOf(current)}</h2>
              {canManage && current.kind === "channel" && groups.length > 1 ? (
                <button type="button" onClick={() => setDelCh(true)} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-danger" aria-label={t("Supprimer le groupe")} title={t("Supprimer le groupe")}><Trash2 className="size-5" aria-hidden="true" /></button>
              ) : null}
            </header>
            {notice}
            <div className="relative flex min-h-0 flex-1 flex-col">
              <div ref={list} onScroll={(e) => { const l = e.currentTarget; near.current = l.scrollHeight - l.scrollTop - l.clientHeight < 120; if (near.current && below) setBelow(false); }} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain" aria-live="polite">
                <div className="space-y-3 px-4 py-4">
                {loading ? <p className="text-center text-sm text-muted">{t("Chargement…")}</p> : messages.length === 0 ? <p className="py-10 text-center text-sm text-muted">{t("Aucun message. Écrivez le premier !")}</p> : null}
                {messages.map((m, i) => {
                  const mine = m.memberId === me, prev = messages[i - 1];
                  const tight = !!prev && prev.memberId === m.memberId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60_000;
                  return (
                    <div key={m.id}>
                      <Message m={m} mine={mine} me={me} nameOf={nameOf} tight={tight} header={tight ? null : `${nameOf(m.memberId, m.author)} · ${fmt(m.createdAt)}`}
                        onMenu={() => setMenu(m.id)} onReply={() => setReplyTo(m.id)} onReact={(e) => react(m.id, e)} onPhoto={() => setPhoto(m.id)} onJump={jump} />
                      {m.id === mineLast?.id ? <p className="mt-1 flex items-center justify-end gap-1 px-1 text-xs text-muted" role="status">{readers.length ? <CheckCheck className="size-4 shrink-0 text-accent" aria-hidden="true" /> : <Check className="size-4 shrink-0" aria-hidden="true" />}{status}</p> : null}
                    </div>
                  );
                })}
                </div>
              </div>
              {below ? <Button type="button" onClick={() => { setBelow(false); scrollDown(); }} className="absolute bottom-3 left-1/2 h-11 -translate-x-1/2 rounded-full" icon={<ArrowDown className="size-5" aria-hidden="true" />}>{t("Nouveaux messages")}</Button> : null}
            </div>
            {writing.length ? (
              <p className="flex items-center gap-2 px-4 pb-2 text-sm text-muted" role="status">
                <span className="flex gap-1" aria-hidden="true">{[0, 150, 300].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-current motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />)}</span>
                {writing.length === 1 ? t("{nom} écrit", { nom: writing[0]! }) : t("{noms} écrivent", { noms: writing.join(", ") })}
              </p>
            ) : null}
            {error ? <p className="px-4 pb-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
            <Composer key={current.id} channel={current.id} title={titleOf(current)} reply={reply} replyName={reply ? nameOf(reply.memberId, reply.author) : ""} onCancelReply={() => setReplyTo(null)} onSent={() => load(current.id, false)} />
          </>
        ) : <p className="m-auto text-sm text-muted">{t("Choisissez une discussion.")}</p>}
      </section>
      {menuFor ? <MessageMenu m={menuFor} me={me} nameOf={nameOf} canDelete={menuFor.memberId === me || canManage} onClose={() => setMenu(null)} onReact={(e) => react(menuFor.id, e)} onReply={() => { setMenu(null); setReplyTo(menuFor.id); }} onDelete={() => { setMenu(null); act(() => deleteMessage(menuFor.id)); }} /> : null}
      {photoFor ? <PhotoView m={photoFor} onClose={() => setPhoto(null)} /> : null}
      <ConfirmDialog open={delCh && !!current} title={t("Supprimer le groupe « {nom} » ?", { nom: current?.name ?? "" })} confirmLabel={t("Supprimer")} danger loading={pending} onCancel={() => setDelCh(false)} onConfirm={() => current && start(async () => { const r = await deleteChannel(current.id).catch(() => ({ ok: false as const, error: OFFLINE })); setDelCh(false); if (!r.ok) return setError(r.error); const next = groups.find((c) => c.id !== current.id); await refreshList(); if (next) pick(next.id); })}>
        {t("Tous les messages de ce groupe sont supprimés.")}
      </ConfirmDialog>
    </div>
  );
}
