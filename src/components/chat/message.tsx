"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Copy, CornerUpLeft, Download, FileText, SmilePlus, Trash2, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { niceSize, REACTIONS } from "@/lib/chat";
import { fileUrl, type ChatMessage } from "./types";
import { VoicePlayer } from "./voice";

/** Découpe un message en texte et liens http(s) cliquables (jamais de HTML). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return <>{parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline">{p}</a> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** Distance à faire glisser pour répondre. */
const SWIPE = 56;

/** Une bulle : texte, photo, vocal ou document, avec sa réponse citée et ses réactions. Doigt laissé dessus : le menu. Glissée sur le côté : répondre. */
export function Message({ m, mine, me, nameOf, header, tight, onMenu, onReply, onReact, onPhoto, onJump }: {
  m: ChatMessage; mine: boolean; me: string; nameOf: (id: string | null, author?: string | null) => string; header: string | null; tight: boolean;
  onMenu: () => void; onReply: () => void; onReact: (emoji: string | null) => void; onPhoto: () => void; onJump: (id: string) => void;
}) {
  const t = useT();
  const bubble = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const press = useRef({ timer: null as ReturnType<typeof setTimeout> | null, x: 0, y: 0, dx: 0, mode: "off" as "off" | "press" | "swipe" | "done" });
  useEffect(() => { const p = press.current; return () => { if (p.timer) clearTimeout(p.timer); }; }, []);
  /** Position de la bulle pendant le geste, sans redessiner la discussion à chaque image. */
  const move = (dx: number, scale = 1, smooth = true) => {
    const b = bubble.current, h = hint.current;
    if (b) { b.style.transition = smooth ? "transform 200ms ease-out" : "none"; b.style.transform = dx || scale !== 1 ? `translateX(${dx}px) scale(${scale})` : ""; }
    if (h) {
      const part = Math.min(1, Math.abs(dx) / SWIPE);
      h.style.transition = smooth ? "opacity 200ms" : "none";
      h.style.opacity = String(part);
      h.style.transform = `translateY(-50%) scale(${0.6 + part * 0.4})`;
      if (dx) { h.style.left = dx > 0 ? "0" : "auto"; h.style.right = dx > 0 ? "auto" : "0"; }
      h.dataset.ready = part === 1 ? "1" : "";
    }
  };
  const drop = () => { const p = press.current; if (p.timer) clearTimeout(p.timer); p.timer = null; };
  const touch = {
    onTouchStart: (e: React.TouchEvent) => {
      drop();
      const f = e.touches[0]!, p = press.current;
      if (e.touches.length > 1) { p.mode = "off"; return move(0); }
      Object.assign(p, { x: f.clientX, y: f.clientY, dx: 0, mode: "press" });
      move(0, 0.96);
      p.timer = setTimeout(() => { p.mode = "done"; move(0); navigator.vibrate?.(10); window.getSelection()?.removeAllRanges(); onMenu(); }, 450);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const f = e.touches[0]!, p = press.current, dx = f.clientX - p.x, dy = f.clientY - p.y;
      if (p.mode === "press" && Math.hypot(dx, dy) > 10) {
        drop();
        // Le bord gauche de l'écran reste au geste « retour » du téléphone, et l'onde d'un vocal sert à avancer dedans.
        p.mode = Math.abs(dx) > Math.abs(dy) * 1.3 && p.x > 24 && !(e.target as Element).closest("[data-seek]") ? "swipe" : "off";
        if (p.mode === "off") move(0);
      }
      if (p.mode !== "swipe") return;
      const to = Math.sign(dx) * Math.min(SWIPE + 16, Math.max(0, Math.abs(dx) - 10));
      if (Math.abs(p.dx) < SWIPE && Math.abs(to) >= SWIPE) navigator.vibrate?.(10);
      p.dx = to;
      move(to, 1, false);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const p = press.current;
      drop();
      move(0);
      if (p.mode === "swipe" || p.mode === "done") e.preventDefault();
      if (p.mode === "swipe" && Math.abs(p.dx) >= SWIPE) onReply();
      p.mode = "off";
    },
    onTouchCancel: () => { drop(); press.current.mode = "off"; move(0); },
  };
  const groups = [...new Set(m.reactions.map((r) => r.emoji))].map((emoji) => ({ emoji, who: m.reactions.filter((r) => r.emoji === emoji).map((r) => r.memberId) }));
  const photo = m.file?.kind === "image";
  const tool = "flex size-9 shrink-0 items-center justify-center rounded-full text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-surface-muted hover:text-text pointer-coarse:hidden";
  const ratio = m.file?.width && m.file.height ? Math.min(2.5, Math.max(0.5, m.file.width / m.file.height)) : 4 / 3;

  return (
    <div id={`m-${m.id}`} className={cn("group flex scroll-my-6 flex-col rounded-2xl transition-colors duration-500 data-[flash]:bg-accent-soft", mine ? "items-end" : "items-start", tight && "-mt-2")}>
      {header ? <p className="mb-1 px-1 text-xs text-muted">{header}</p> : null}
      <div className={cn("relative flex max-w-[85%] items-center gap-1", mine && "flex-row-reverse")}>
        {/* Se découvre derrière la bulle qu'on fait glisser ; se colore quand on peut lâcher. */}
        <span ref={hint} aria-hidden="true" className="pointer-events-none absolute top-1/2 flex size-9 items-center justify-center rounded-full bg-surface-muted text-muted opacity-0 data-[ready=1]:bg-accent data-[ready=1]:text-accent-foreground"><CornerUpLeft className="size-5" /></span>
        {m.deleted ? <p className="rounded-2xl border border-dashed border-border px-3 py-2 text-sm text-muted italic">{t("Message supprimé")}</p> : (
          <div
            ref={bubble}
            {...touch}
            onContextMenu={(e) => { if ((e.nativeEvent as PointerEvent).pointerType === "touch") e.preventDefault(); }}
            style={{ WebkitTouchCallout: "none" }}
            className={cn("min-w-0 rounded-2xl text-sm break-words whitespace-pre-wrap pointer-coarse:touch-pan-y", photo && !m.reply ? "overflow-hidden" : "px-3 py-2", mine ? "bg-accent text-accent-foreground" : "bg-surface-muted")}
          >
            {m.reply ? (
              <button type="button" onClick={() => onJump(m.reply!.id)} className={cn("mb-1.5 block w-full border-l-4 py-0.5 pl-2 text-left", mine ? "border-accent-foreground" : "border-accent")}>
                <span className="block font-semibold">{nameOf(m.reply.memberId, m.reply.author)}</span>
                <span className="block max-h-10 overflow-hidden leading-5">{m.reply.deleted ? t("Message supprimé") : t(m.reply.body)}</span>
              </button>
            ) : null}
            {photo ? (
              <button type="button" onClick={onPhoto} className="block w-64 max-w-full" aria-label={t("Agrandir la photo")}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé, servi selon les droits de la personne */}
                <img src={fileUrl(m.id)} alt={m.file!.name} loading="lazy" draggable={false} style={{ aspectRatio: ratio }} className={cn("w-full object-cover", m.reply && "rounded-lg")} />
              </button>
            ) : m.file?.kind === "audio" ? <VoicePlayer id={m.id} seconds={m.file.seconds ?? 1} peaks={m.file.peaks} mine={mine} />
              : m.file ? (
                <a href={fileUrl(m.id, true)} download={m.file.name} className="flex items-center gap-3 py-1">
                  <FileText className="size-8 shrink-0" aria-hidden="true" />
                  <span className="min-w-0"><span className="block font-medium break-all">{m.file.name}</span><span className="block text-xs">{niceSize(m.file.size, t.locale)} · {t("Télécharger")}</span></span>
                </a>
              ) : <Linkified text={m.body} />}
          </div>
        )}
        {!m.deleted ? (
          <>
            <button type="button" onClick={onMenu} className={tool} aria-label={t("Réagir ou supprimer")} title={t("Réagir ou supprimer")}><SmilePlus className="size-5" aria-hidden="true" /></button>
            <button type="button" onClick={onReply} className={tool} aria-label={t("Répondre")} title={t("Répondre")}><CornerUpLeft className="size-5" aria-hidden="true" /></button>
          </>
        ) : null}
      </div>
      {groups.length ? (
        <div className="mt-1 flex flex-wrap gap-1 px-1">
          {groups.map((g) => {
            const own = g.who.includes(me), who = g.who.map((x) => nameOf(x)).join(", ");
            return <button key={g.emoji} type="button" onClick={() => onReact(own ? null : g.emoji)} aria-pressed={own} title={who} aria-label={`${g.emoji} ${who}`} className={cn("flex h-8 items-center gap-1 rounded-full border px-2.5 text-sm", own ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-muted")}><span>{g.emoji}</span>{g.who.length > 1 ? <span className="tabular-nums">{g.who.length}</span> : null}</button>;
          })}
        </div>
      ) : null}
    </div>
  );
}

function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return ref;
}

/** Menu d'un message : réactions, répondre, copier, supprimer. */
export function MessageMenu({ m, me, canDelete, nameOf, onClose, onReact, onReply, onDelete }: { m: ChatMessage; me: string; canDelete: boolean; nameOf: (id: string | null) => string; onClose: () => void; onReact: (emoji: string | null) => void; onReply: () => void; onDelete: () => void }) {
  const t = useT();
  const ref = useDialog(onClose);
  const [sure, setSure] = useState(false);
  const own = m.reactions.find((r) => r.memberId === me)?.emoji;
  const row = "flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-base hover:bg-surface-muted";
  return (
    <div data-message-menu className="fixed inset-0 z-50 flex items-end justify-center p-3 select-none pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label={t("Message")}>
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div ref={ref} tabIndex={-1} className="relative w-full max-w-sm rounded-[22px] bg-surface p-3 shadow-xl outline-none! select-none">
        <div className="flex justify-between">
          {REACTIONS.map((e) => <button key={e} type="button" onClick={() => onReact(own === e ? null : e)} aria-pressed={own === e} aria-label={t("Réagir avec {emoji}", { emoji: e })} className={cn("flex size-12 items-center justify-center rounded-full text-2xl hover:bg-surface-muted", own === e && "bg-accent-soft")}>{e}</button>)}
        </div>
        {m.reactions.length ? <p className="px-3 pt-2 text-sm text-muted">{m.reactions.map((r) => `${r.emoji} ${nameOf(r.memberId)}`).join(" · ")}</p> : null}
        <div className="mt-2 border-t border-border pt-2">
          <button type="button" className={row} onClick={onReply}><CornerUpLeft className="size-5 text-muted" aria-hidden="true" />{t("Répondre")}</button>
          {m.file ? <a className={row} href={fileUrl(m.id, true)} download={m.file.name} onClick={onClose}><Download className="size-5 text-muted" aria-hidden="true" />{t("Télécharger")}</a>
            : <button type="button" className={row} onClick={() => { void navigator.clipboard?.writeText(m.body).catch(() => {}); onClose(); }}><Copy className="size-5 text-muted" aria-hidden="true" />{t("Copier")}</button>}
          {canDelete ? <button type="button" className={cn(row, "text-danger")} onClick={() => (sure ? onDelete() : setSure(true))}><Trash2 className="size-5" aria-hidden="true" />{sure ? t("Oui, supprimer pour tout le monde") : t("Supprimer")}</button> : null}
        </div>
      </div>
    </div>
  );
}

/** Photo en grand. */
export function PhotoView({ m, onClose }: { m: ChatMessage; onClose: () => void }) {
  const t = useT();
  const ref = useDialog(onClose);
  const b = "flex size-11 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/80";
  return (
    <div ref={ref} tabIndex={-1} className="fixed inset-0 z-[70] flex outline-none! items-center justify-center bg-black/90" role="dialog" aria-modal="true" aria-label={t("Photo")}>
      <button type="button" className="absolute inset-0" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé */}
      <img src={fileUrl(m.id)} alt={m.file?.name ?? ""} className="relative max-h-full max-w-full object-contain" />
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 flex gap-2">
        <a href={fileUrl(m.id, true)} download={m.file?.name} className={b} aria-label={t("Télécharger")}><Download className="size-5" aria-hidden="true" /></a>
        <button type="button" onClick={onClose} className={b} aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
      </div>
    </div>
  );
}
