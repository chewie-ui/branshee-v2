"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Eraser, Grid2x2, Hand, Highlighter, PenLine, Plus, Redo2, Rows3, Trash2, Undo2, X } from "lucide-react";
import { useAppLocale, useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { cn } from "@/lib/cn";
import { drawStroke, HIGHLIGHTS, hits, INKS, PAGE_H, PAGE_W, paperLines, PAPERS, pointsOf, type Paper, type Stroke } from "@/lib/ink";
import type { PageInk, PageMeta } from "@/server/notebook";
import { flip } from "./flip";

type Tool = "p" | "h" | "e";
type Save = "ok" | "busy" | "error" | "stop";
type Sheet = PageMeta & { strokes: Stroke[] | null; undo: Stroke[][]; redo: Stroke[][]; dirty: boolean; edits: number };
const PEN_W = [2.6, 4.2, 7], HI_W = [22, 32, 46];
const PEN_KEY = "sky_carnet_stylet";
const sheetOf = (p: PageMeta | PageInk): Sheet => ({ ...p, strokes: "strokes" in p ? p.strokes : p.blank ? [] : null, undo: [], redo: [], dirty: false, edits: 0 });

/** Nouvel état d'une page, avec son historique (annuler, rétablir). */
function edit(s: Sheet, next: Stroke[], history: boolean) {
  if (history) { s.undo.push(s.strokes ?? []); if (s.undo.length > 100) s.undo.shift(); s.redo = []; }
  s.strokes = next; s.dirty = true; s.edits++;
}
function turnPaper(s: Sheet) { s.paper = PAPERS[(PAPERS.indexOf(s.paper) + 1) % PAPERS.length] as Paper; }
/** Ce que l'interface affiche : une copie légère, les traits restent hors de React. */
type View = { at: number; list: { id: string; date: string; blank: boolean }[]; undo: boolean; redo: boolean; loaded: boolean };
const viewOf = (list: Sheet[], at: number): View => { const c = list[at]; return { at, list: list.map((s) => ({ id: s.id, date: s.date, blank: s.strokes ? !s.strokes.length : s.blank })), undo: !!c?.undo.length, redo: !!c?.redo.length, loaded: !!c?.strokes }; };

/** Carnet en plein écran. Au stylet on écrit, au doigt on tourne les pages ; sans stylet, le doigt ou la souris écrit. */
export function Notebook({ customer, pages: first, canWrite, canExport, today, back, pdf }: { customer: { id: string; name: string }; pages: PageMeta[]; canWrite: boolean; canExport: boolean; today: string; back: string; pdf: string }) {
  const t = useT();
  const locale = useAppLocale();
  const [ready, setReady] = useState(false);
  const sheets = useRef<Sheet[]>([]);
  const at = useRef(0);
  const [view, setView] = useState<View>({ at: 0, list: [], undo: false, redo: false, loaded: false });
  const render = useCallback(() => setView(viewOf(sheets.current, at.current)), []);
  const [tool, setTool] = useState<Tool>("p");
  const [color, setColor] = useState({ p: 0, h: 0 });
  const [size, setSize] = useState({ p: 1, h: 1 });
  const [finger, setFinger] = useState(true);
  const [status, setStatus] = useState<Save>("ok");
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState(false);
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const book = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const pan = useRef(0);
  const flipping = useRef(false);
  const alive = useRef(true);
  // Lus par les écouteurs du stylet, sans les reposer à chaque choix d'outil.
  const opt = useRef({ tool, color, size, finger });
  useEffect(() => { opt.current = { tool, color, size, finger }; });

  const long = useCallback((d: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)), [locale]);

  // ───────── Dessin ─────────
  const scale = useCallback(() => (main.current ? main.current.width / PAGE_W : 1), []);
  const paint = useCallback((cv: HTMLCanvasElement, s: Sheet | undefined, i: number) => {
    const g = cv.getContext("2d")!, k = cv.width / PAGE_W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#fffdf9"; g.fillRect(0, 0, cv.width, cv.height);
    if (!s) return;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.strokeStyle = "#dbe0f0"; g.lineWidth = 1.2; g.beginPath();
    for (const [x1, y1, x2, y2] of paperLines(s.paper)) { g.moveTo(x1, y1); g.lineTo(x2, y2); }
    g.stroke();
    g.fillStyle = "#8a86a0"; g.font = `700 21px "Nunito Variable", system-ui, sans-serif`; g.textAlign = "left";
    const d = long(s.date); g.fillText(d.charAt(0).toUpperCase() + d.slice(1), 92, 62);
    g.textAlign = "right"; g.fillText(String(i + 1), PAGE_W - 40, 62);
    if (s.strokes === null) { g.textAlign = "center"; g.fillText(t("Chargement…"), PAGE_W / 2, PAGE_H / 2); return; }
    for (const x of s.strokes) if (x.t === "h") drawStroke(g, x);
    for (const x of s.strokes) if (x.t === "p") drawStroke(g, x);
  }, [long, t]);
  const draw = useCallback(() => { if (main.current) paint(main.current, sheets.current[at.current], at.current); }, [paint]);
  const shot = useCallback((i: number, small = false) => {
    const cv = document.createElement("canvas"), r = small ? 0.45 : 1;
    cv.width = Math.round((main.current?.width ?? 800) * r); cv.height = Math.round((main.current?.height ?? 1066) * r);
    paint(cv, sheets.current[i], i);
    return cv;
  }, [paint]);
  const cover = useCallback(() => {
    const cv = document.createElement("canvas"); cv.width = main.current!.width; cv.height = main.current!.height;
    const g = cv.getContext("2d")!, k = cv.width / PAGE_W; g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = "#15123a"; g.fillRect(0, 0, PAGE_W, PAGE_H);
    g.fillStyle = "#fffdf9"; g.beginPath(); g.roundRect(200, 380, 620, 230, 26); g.fill();
    g.fillStyle = "#15123a"; g.textAlign = "center"; g.font = `900 52px "Nunito Variable", system-ui, sans-serif`; g.fillText(customer.name, 510, 490, 560);
    g.fillStyle = "#615d70"; g.font = `700 28px "Nunito Variable", system-ui, sans-serif`; g.fillText(t("Carnet"), 510, 545);
    g.fillStyle = "#ffc83d"; g.translate(510, 900); g.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 16 : 60, a = (Math.PI / 4) * i - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill();
    return cv;
  }, [customer.name, t]);

  // ───────── Enregistrement ─────────
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (saving.current) { await saving.current; if (!sheets.current.some((s) => s.dirty)) return; }
    const run = async () => {
      for (const s of sheets.current.filter((x) => x.dirty && x.strokes)) {
        const n = s.edits;
        setStatus("busy");
        try {
          const r = await fetch(`/api/carnet/${s.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ rev: s.rev, paper: s.paper, strokes: s.strokes }) });
          const b = (await r.json().catch(() => ({}))) as { rev?: number; error?: string };
          if (!r.ok) {
            setError(t(b.error ?? "L'enregistrement a échoué."));
            // Refus définitif (droits, conflit, page supprimée) : on garde tout à l'écran, sans réessayer en boucle.
            if (r.status < 500 && r.status !== 429) { setStatus("stop"); return; }
            throw new Error("retry");
          }
          s.rev = b.rev!;
          s.blank = !s.strokes!.length;
          if (s.edits === n) s.dirty = false;
        } catch {
          setStatus("error");
          if (alive.current) timer.current = setTimeout(() => void flushRef.current(), 4000);
          return;
        }
      }
      setError(null);
      setStatus("ok");
      if (sheets.current.some((s) => s.dirty)) timer.current = setTimeout(() => void flushRef.current(), 500);
    };
    saving.current = run().finally(() => { saving.current = null; });
    return saving.current;
  }, [t]);
  useEffect(() => { flushRef.current = flush; });
  const changed = useCallback((s: Sheet, next: Stroke[], history = true) => {
    edit(s, next, history);
    setStatus((v) => (v === "stop" ? v : "busy"));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), 800);
    render();
  }, [render]);
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.visibilityState === "hidden") void flushRef.current(); };
    const leave = (e: BeforeUnloadEvent) => { if (sheets.current.some((s) => s.dirty)) e.preventDefault(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => { alive.current = false; void flushRef.current(); document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", leave); };
  }, []);

  // ───────── Pages ─────────
  const load = useCallback(async (i: number) => {
    const s = sheets.current[i];
    if (!s || s.strokes) return;
    const r = await fetch(`/api/carnet/${s.id}`).catch(() => null);
    if (r?.ok) { const p = (await r.json()) as PageInk; if (!s.strokes) Object.assign(s, { strokes: p.strokes, rev: p.rev, paper: p.paper }); }
    else setError(t(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Cette page n'a pas pu être chargée."));
  }, [t]);
  const near = useCallback((i: number) => { void Promise.all([load(i - 1), load(i + 1)]); }, [load]);
  const move = useCallback((y: number) => {
    const s = stage.current, b = book.current;
    if (!s || !b) return;
    pan.current = Math.min(0, Math.max(y, s.clientHeight - b.offsetHeight - 32));
    b.style.transform = `translateY(${pan.current}px)`;
  }, []);
  const go = useCallback(async (to: number) => {
    const from = at.current;
    if (flipping.current || to === from || to < 0 || to >= sheets.current.length || !book.current) return;
    flipping.current = true;
    void flushRef.current();
    await load(to);
    const steps = Math.min(6, Math.abs(to - from)), forward = to > from, host = book.current;
    move(0);
    if (forward) {
      const fronts = Array.from({ length: steps }, (_, k) => shot(k ? Math.min(from + k, to - 1) : from, steps > 1));
      at.current = to; draw(); render();
      // La première feuille part au-dessus des suivantes.
      await Promise.all(fronts.map((f, k) => ({ f, k })).reverse().map(({ f, k }) => flip(host, f, { delay: k * 85, ms: steps > 1 ? 560 : 720, bands: steps > 1 ? 10 : 14 })));
    } else {
      const fronts = Array.from({ length: steps }, (_, k) => shot(k === steps - 1 ? to : Math.max(from - 1 - k, to), steps > 1));
      await Promise.all(fronts.map((f, k) => flip(host, f, { back: true, delay: k * 85, ms: steps > 1 ? 560 : 720, bands: steps > 1 ? 10 : 14 })));
      at.current = to; draw(); render();
    }
    flipping.current = false;
    near(to);
  }, [draw, load, move, near, render, shot]);
  const add = useCallback(async () => {
    if (flipping.current || working) return;
    setWorking(true);
    await flushRef.current();
    try {
      const r = await fetch("/api/carnet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customerId: customer.id, paper: sheets.current.at(-1)?.paper ?? "lignes" }) });
      const p = (await r.json()) as PageMeta & { error?: string };
      if (!r.ok) { setError(t(p.error ?? "La page n'a pas pu être ajoutée.")); return; }
      const known = sheets.current.findIndex((s) => s.id === p.id);
      if (known >= 0) Object.assign(sheets.current[known]!, { date: p.date, paper: p.paper, rev: p.rev });
      else sheets.current.push(sheetOf(p));
      render();
      const i = known >= 0 ? known : sheets.current.length - 1;
      if (i === at.current) draw(); else await go(i);
    } catch { setError(t("La page n'a pas pu être ajoutée. Vérifiez votre connexion.")); } finally { setWorking(false); }
  }, [customer.id, draw, go, render, t, working]);
  const remove = async () => {
    const s = sheets.current[at.current]!;
    setWorking(true);
    s.dirty = false;
    await saving.current;
    const r = await fetch(`/api/carnet/${s.id}`, { method: "DELETE" }).catch(() => null);
    setWorking(false); setAsking(false);
    if (!r?.ok) { setError(t("La page n'a pas pu être supprimée.")); return; }
    sheets.current.splice(at.current, 1);
    at.current = Math.max(0, Math.min(at.current, sheets.current.length - 1));
    if (!sheets.current.length) { render(); draw(); void add(); return; }
    await load(at.current); near(at.current); draw(); render();
  };

  // ───────── Ouverture ─────────
  useEffect(() => {
    sheets.current = first.map(sheetOf);
    at.current = Math.max(0, first.length - 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- le stylet déjà vu sur cet appareil n'est connu que du navigateur
    try { if (localStorage.getItem(PEN_KEY)) setFinger(false); } catch {}
    setReady(true);
    render();
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = before; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le carnet garde ses pages lui-même après l'ouverture
  }, []);
  useLayoutEffect(() => {
    const s = stage.current;
    if (!ready || !s) return;
    const fit = () => setWidth(Math.min(s.clientWidth - (s.clientWidth < 640 ? 16 : 48), 920));
    fit();
    const o = new ResizeObserver(fit); o.observe(s);
    return () => o.disconnect();
  }, [ready]);
  useLayoutEffect(() => {
    if (!width || !main.current || !over.current) return;
    const k = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1)), w = Math.round(width * k), h = Math.round((w * PAGE_H) / PAGE_W);
    for (const c of [main.current, over.current]) { c.width = w; c.height = h; }
    draw(); move(pan.current);
  }, [width, draw, move]);
  const opened = useRef(false);
  useEffect(() => {
    if (!width || opened.current) return;
    opened.current = true;
    void (async () => {
      flipping.current = true;
      await Promise.all([document.fonts.load('800 20px "Nunito Variable"').catch(() => {}), load(at.current)]);
      draw();
      await flip(book.current!, cover(), { cover: true, bands: 1, ms: 900, delay: 260 });
      flipping.current = false;
      render();
      near(at.current);
      if (!sheets.current.length && canWrite) void add();
    })();
  }, [width, load, draw, cover, near, add, canWrite, render]);

  // ───────── Stylet, doigt, souris ─────────
  useEffect(() => {
    const el = stage.current;
    if (!ready || !el) return;
    let live: Stroke | null = null, id = -1, drawn = 0, wiped: Stroke[] | null = null, lastPen = 0;
    let slide: { id: number; x: number; y: number; t: number; pan: number } | null = null;
    const touches = new Set<number>();
    const pos = (e: PointerEvent) => { const r = main.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * PAGE_W, ((e.clientY - r.top) / r.height) * PAGE_H] as const; };
    const push = (e: PointerEvent) => {
      const [x, y] = pos(e), p = live!.p, X = Math.round(x * 10), Y = Math.round(y * 10);
      const m = p.length;
      if (m >= 3 && Math.hypot(X - p[m - 3]!, Y - p[m - 2]!) < 14) return;
      if (m >= 17900) return;
      const raw = e.pointerType === "pen" && e.pressure ? e.pressure : 0.5;
      // Pression adoucie : pas de saut d'épaisseur d'un point à l'autre.
      p.push(Math.max(-1000, Math.min(X, 19000)), Math.max(-1000, Math.min(Y, 19000)), Math.round((m ? p[m - 1]! * 0.6 : raw * 40) + raw * (m ? 40 : 60)));
    };
    const ink = (g: CanvasRenderingContext2D) => { const k = scale(); g.setTransform(k, 0, 0, k, 0, 0); };
    const show = (end = false) => {
      if (!live) return;
      if (live.t === "h") { const g = over.current!.getContext("2d")!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.current!.width, over.current!.height); ink(g); drawStroke(g, live); return; }
      const g = main.current!.getContext("2d")!; ink(g);
      const n = end ? pointsOf(live) : pointsOf(live) - 1;
      if (n > drawn) { drawStroke(g, live, drawn, n); drawn = n; }
    };
    const wipe = (e: PointerEvent) => {
      const s = sheets.current[at.current]!, [x, y] = pos(e), keep = s.strokes!.filter((k) => !hits(k, x, y, 14));
      if (keep.length !== s.strokes!.length) { s.strokes = keep; draw(); }
    };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest("[data-ui]") || flipping.current) return;
      const pen = e.pointerType === "pen";
      if (pen) { lastPen = e.timeStamp; if (opt.current.finger) { setFinger(false); opt.current.finger = false; try { localStorage.setItem(PEN_KEY, "1"); } catch {} } slide = null; }
      if (e.pointerType === "touch") touches.add(e.pointerId);
      const writes = canWrite && (pen || (e.pointerType === "mouse" ? e.button === 0 : opt.current.finger && touches.size === 1));
      const s = sheets.current[at.current];
      if (writes && s?.strokes && id === -1) {
        const [x, y] = pos(e);
        if (x < 0 || y < 0 || x > PAGE_W || y > PAGE_H) return;
        e.preventDefault(); id = e.pointerId; el.setPointerCapture(id);
        const rub = opt.current.tool === "e" || (e.buttons & 32) > 0;
        if (rub) { wiped = s.strokes; wipe(e); return; }
        const k = opt.current.tool === "h" ? "h" : "p";
        live = { t: k, c: opt.current.color[k], w: (k === "h" ? HI_W : PEN_W)[opt.current.size[k]]!, p: [] }; drawn = 0;
        push(e); show();
        return;
      }
      // Deuxième doigt pendant qu'on écrit au doigt : on voulait défiler, le début de trait est oublié.
      if (e.pointerType === "touch" && touches.size === 2 && (live || wiped) && opt.current.finger) { if (wiped) sheets.current[at.current]!.strokes = wiped; live = null; wiped = null; id = -1; over.current!.getContext("2d")!.clearRect(0, 0, 9999, 9999); draw(); }
      // La paume posée juste après le stylet ne fait rien.
      if (e.pointerType === "touch" && id === -1 && e.timeStamp - lastPen > 500) slide = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, pan: pan.current };
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId === id) {
        const all = e.getCoalescedEvents?.() ?? [];
        for (const c of all.length ? all : [e]) { if (wiped) wipe(c); else if (live) push(c); }
        show();
        if (e.pointerType === "pen") lastPen = e.timeStamp;
      } else if (slide?.id === e.pointerId) move(slide.pan + e.clientY - slide.y);
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      const s = sheets.current[at.current];
      if (e.pointerId === id) {
        id = -1;
        if (e.pointerType === "pen") lastPen = e.timeStamp;
        if (wiped && s) { const before = wiped, after = s.strokes!; wiped = null; if (before.length !== after.length) { s.strokes = before; changed(s, after); } }
        else if (live && s) { show(true); const done = live; live = null; if (done.p.length) { changed(s, [...(s.strokes ?? []), done]); if (done.t === "h") { over.current!.getContext("2d")!.setTransform(1, 0, 0, 1, 0, 0); over.current!.getContext("2d")!.clearRect(0, 0, over.current!.width, over.current!.height); draw(); } } }
        return;
      }
      if (slide?.id === e.pointerId) {
        const dx = e.clientX - slide.x, dy = e.clientY - slide.y, quick = e.timeStamp - slide.t < 700;
        slide = null;
        if (e.type === "pointerup" && quick && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) void go(at.current + (dx < 0 ? 1 : -1));
      }
    };
    // Safari : ni loupe, ni sélection, ni défilement de la page sous le stylet.
    const still = (e: TouchEvent) => { if (!(e.target as Element).closest("[data-ui]")) e.preventDefault(); };
    const wheel = (e: WheelEvent) => { if (!(e.target as Element).closest("[data-scroll]")) move(pan.current - e.deltaY); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", onMove); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("touchstart", still, { passive: false }); el.addEventListener("touchmove", still, { passive: false }); el.addEventListener("wheel", wheel, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.removeEventListener("touchstart", still); el.removeEventListener("touchmove", still); el.removeEventListener("wheel", wheel);
    };
  }, [ready, canWrite, changed, draw, go, move, scale]);

  const undo = useCallback(() => { const s = sheets.current[at.current]; const p = s?.undo.pop(); if (!s || !p) return; s.redo.push(s.strokes!); changed(s, p, false); draw(); }, [changed, draw]);
  const redo = useCallback(() => { const s = sheets.current[at.current]; const p = s?.redo.pop(); if (!s || !p) return; s.undo.push(s.strokes!); changed(s, p, false); draw(); }, [changed, draw]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (asking) return;
      if (overview) { if (e.key === "Escape") setOverview(false); return; }
      if (e.key === "ArrowRight" || e.key === "PageDown") void go(at.current + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") void go(at.current - 1);
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [asking, overview, go, undo, redo]);
  const paper = () => { const cur = sheets.current[at.current]; if (!cur) return; turnPaper(cur); changed(cur, cur.strokes ?? [], false); draw(); };
  const quit = async () => { await flushRef.current(); window.location.assign(back); };
  const sheetAt = useCallback((i: number) => sheets.current[i], []);

  if (!ready) return null;
  const list = view.list, cur = list[view.at], last = list.at(-1), newDay = !!last && last.date !== today;
  const btn = "flex size-11 shrink-0 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-muted disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-accent";
  const kind = tool === "h" ? "h" : "p";
  const tools: [Tool, string, typeof PenLine][] = [["p", t("Stylo"), PenLine], ["h", t("Surligneur"), Highlighter], ["e", t("Gomme"), Eraser]];
  return createPortal(
    <div data-look="sky" data-app-dialog="" className="fixed inset-0 z-40 flex flex-col bg-[#e9e3da] text-text select-none in-data-[theme=dark]:bg-background" role="region" aria-label={t("Carnet de {name}", { name: customer.name })}>
      <header data-ui className="relative z-10 flex flex-wrap items-center gap-x-1 gap-y-1 bg-surface px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-4">
        <button type="button" className={btn} onClick={() => void quit()} aria-label={t("Retour à la fiche")}><ArrowLeft className="size-5" aria-hidden="true" /></button>
        <div className="mr-auto min-w-0 px-1">
          <p className="font-semibold break-words">{customer.name}</p>
          <p className={cn("text-sm", status === "error" || status === "stop" ? "text-danger" : "text-muted")} role="status">{status === "ok" ? t(canWrite ? "Tout est enregistré" : "Lecture seule") : status === "busy" ? t("Enregistrement…") : status === "error" ? t("Pas enregistré, nouvel essai…") : t("Pas enregistré")}</p>
        </div>
        <button type="button" className={btn} onClick={() => setOverview(true)} aria-label={t("Toutes les pages")} title={t("Toutes les pages")}><Grid2x2 className="size-5" aria-hidden="true" /></button>
        {canExport && list.some((s) => !s.blank) ? <a className={btn} href={pdf} target="_blank" rel="noopener" aria-label={t("Télécharger en PDF")} title={t("Télécharger en PDF")}><Download className="size-5" aria-hidden="true" /></a> : null}
        {canWrite ? <button type="button" className={btn} disabled={!cur || working} onClick={() => setAsking(true)} aria-label={t("Supprimer cette page")} title={t("Supprimer cette page")}><Trash2 className="size-5" aria-hidden="true" /></button> : null}
        {canWrite ? <button type="button" disabled={working} onClick={() => void add()} className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-accent sm:ml-1 px-4 text-sm font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Plus className="size-4" aria-hidden="true" />{newDay ? t("Nouvelle séance") : t("Page")}</button> : null}
      </header>
      {error ? <div data-ui className="z-10 flex items-center gap-3 bg-danger-soft px-4 py-2 text-sm text-danger" role="alert"><span className="flex-1">{error}</span>{status === "stop" ? <button type="button" className="min-h-11 font-semibold underline" onClick={() => window.location.reload()}>{t("Recharger la page")}</button> : null}<button type="button" className="flex size-11 items-center justify-center" onClick={() => setError(null)} aria-label={t("Fermer")}><X className="size-4" aria-hidden="true" /></button></div> : null}

      <div ref={stage} className={cn("relative flex-1 touch-none overflow-hidden", canWrite && "cursor-crosshair")}>
        <div ref={book} className="absolute top-4 left-1/2 rounded-r-2xl rounded-l-lg shadow-[0_2px_0_#fff,0_4px_0_#d8d2c8,0_6px_0_#fff,0_8px_0_#d8d2c8,0_24px_50px_-12px_rgb(21_18_58/0.35)]" style={{ width: width || 1, height: (width * PAGE_H) / PAGE_W, marginLeft: -(width / 2) }}>
          <canvas ref={main} className="absolute inset-0 size-full rounded-r-2xl rounded-l-lg" aria-label={cur ? t("Page {n} sur {total}, {date}", { n: view.at + 1, total: list.length, date: long(cur.date) }) : undefined} role="img" />
          <canvas ref={over} className="pointer-events-none absolute inset-0 size-full mix-blend-multiply" aria-hidden="true" />
          {/* Anneaux du carnet */}
          <div className="pointer-events-none absolute inset-y-6 -left-2 z-[7] flex w-7 flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 15 }, (_, i) => <span key={i} className="h-2.5 rounded-full bg-linear-to-b from-[#5d5890] to-[#15123a] shadow-sm" />)}
          </div>
        </div>
      </div>

      <footer data-ui className="relative z-10 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 bg-surface lg:gap-x-3 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {canWrite ? (
          <>
            <div className="flex rounded-full bg-surface-muted p-1" role="group" aria-label={t("Outils")}>
              {tools.map(([k, label, Icon]) => <button key={k} type="button" aria-pressed={tool === k} aria-label={label} title={label} onClick={() => setTool(k)} className={cn("flex size-11 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent", tool === k ? "bg-accent text-accent-foreground" : "text-muted hover:text-text")}><Icon className="size-5" aria-hidden="true" /></button>)}
            </div>
            {tool !== "e" ? (
              <>
                <div className="flex" role="group" aria-label={t("Couleur")}>
                  {(kind === "h" ? HIGHLIGHTS : INKS).map((c, i) => <button key={c} type="button" aria-pressed={color[kind] === i} aria-label={t("Couleur {n}", { n: i + 1 })} onClick={() => setColor((v) => ({ ...v, [kind]: i }))} className="flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"><span className={cn("size-6 rounded-full transition-transform", color[kind] === i ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "border border-border-strong")} style={{ backgroundColor: c }} /></button>)}
                </div>
                <div className="flex" role="group" aria-label={t("Épaisseur")}>
                  {[t("Fin"), t("Moyen"), t("Épais")].map((label, i) => <button key={i} type="button" aria-pressed={size[kind] === i} aria-label={label} title={label} onClick={() => setSize((v) => ({ ...v, [kind]: i }))} className={cn("flex h-11 w-9 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent", size[kind] === i ? "bg-surface-muted" : "")}><span className="rounded-full bg-text" style={{ width: 5 + i * 5, height: 5 + i * 5 }} /></button>)}
                </div>
              </>
            ) : null}
            <div className="flex">
              <button type="button" className={btn} disabled={!view.undo} onClick={undo} aria-label={t("Annuler le dernier trait")}><Undo2 className="size-5" aria-hidden="true" /></button>
              <button type="button" className={btn} disabled={!view.redo} onClick={redo} aria-label={t("Rétablir")}><Redo2 className="size-5" aria-hidden="true" /></button>
              <button type="button" className={btn} disabled={!view.loaded} onClick={paper} aria-label={t("Changer le papier : lignes, carreaux ou blanc")} title={t("Changer le papier : lignes, carreaux ou blanc")}><Rows3 className="size-5" aria-hidden="true" /></button>
              <button type="button" className={cn(btn, finger && "bg-accent-soft text-accent")} aria-pressed={finger} onClick={() => { setFinger(!finger); try { if (finger) localStorage.setItem(PEN_KEY, "1"); else localStorage.removeItem(PEN_KEY); } catch {} }} aria-label={t("Écrire au doigt")} title={t("Écrire au doigt")}><Hand className="size-5" aria-hidden="true" /></button>
            </div>
          </>
        ) : null}
        <div className="flex items-center">
          <button type="button" className={btn} disabled={view.at === 0} onClick={() => void go(at.current - 1)} aria-label={t("Page précédente")}><ChevronLeft className="size-6" aria-hidden="true" /></button>
          <span className="min-w-14 text-center text-sm font-semibold tabular-nums">{list.length ? `${view.at + 1} / ${list.length}` : "–"}</span>
          <button type="button" className={btn} disabled={view.at >= list.length - 1} onClick={() => void go(at.current + 1)} aria-label={t("Page suivante")}><ChevronRight className="size-6" aria-hidden="true" /></button>
        </div>
      </footer>

      {overview ? <Overview list={list} sheetAt={sheetAt} current={view.at} long={long} load={load} paint={paint} onClose={() => setOverview(false)} onPick={(i) => { setOverview(false); void go(i); }} /> : null}
      <ConfirmDialog open={asking} title={t("Supprimer cette page ?")} confirmLabel={t("Supprimer")} danger loading={working} onCancel={() => setAsking(false)} onConfirm={() => void remove()}>{t("Tout ce qui est écrit sur cette page sera effacé définitivement.")}</ConfirmDialog>
    </div>,
    document.body,
  );
}

/** Toutes les pages, rangées par séance. Une vignette ne charge sa page que lorsqu'elle est visible. */
function Overview({ list, sheetAt, current, long, load, paint, onClose, onPick }: { list: View["list"]; sheetAt: (i: number) => Sheet | undefined; current: number; long: (d: string) => string; load: (i: number) => Promise<void>; paint: (c: HTMLCanvasElement, s: Sheet | undefined, i: number) => void; onClose: () => void; onPick: (i: number) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = box.current!;
    root.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "center" });
    const o = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { o.unobserve(e.target); const c = e.target as HTMLCanvasElement, i = Number(c.dataset.i); void load(i).then(() => paint(c, sheetAt(i), i)); } }, { root, rootMargin: "300px" });
    root.querySelectorAll("canvas").forEach((c) => o.observe(c));
    return () => o.disconnect();
  }, [list, sheetAt, load, paint]);
  const days: { date: string; pages: number[] }[] = [];
  list.forEach((s, i) => { const d = days.at(-1); if (d?.date === s.date) d.pages.push(i); else days.push({ date: s.date, pages: [i] }); });
  return (
    <div data-ui className="absolute inset-0 z-20 flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={t("Toutes les pages")}>
      <div className="flex items-center gap-3 bg-surface px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2"><h2 className="flex-1 text-lg font-semibold">{t("Toutes les pages")}</h2><button type="button" onClick={onClose} autoFocus className="flex size-11 items-center justify-center rounded-full hover:bg-surface-muted" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button></div>
      <div ref={box} data-scroll className="flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-8">
        {days.map((d) => (
          <section key={d.pages[0]} className="mx-auto mb-8 max-w-5xl">
            <h3 className="mb-3 font-semibold first-letter:uppercase">{long(d.date)}</h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-4">
              {d.pages.map((i) => (
                <li key={list[i]!.id}>
                  <button type="button" onClick={() => onPick(i)} aria-current={i === current ? "page" : undefined} aria-label={t("Page {n}", { n: i + 1 })} className={cn("block w-full overflow-hidden rounded-xl bg-[#fffdf9] shadow-sm transition-transform hover:-translate-y-1 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", i === current && "ring-3 ring-accent")}>
                    <canvas data-i={i} width={375} height={500} className="block aspect-3/4 w-full" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
