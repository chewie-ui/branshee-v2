"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSpacePath } from "@/lib/use-space-path";
import { ArrowLeft, Check, LifeBuoy, Mic, MousePointerClick, Send, Square, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { ProSupportChat } from "@/components/support/pro-support-chat";
import { cn } from "@/lib/cn";
import { MAX_TEXT, segments, type ChatTurn } from "@/lib/assistant";
import { assistantTurn, confirmAssistantAction, stopAssistant } from "@/server/actions/assistant";
import { doClick, fillField, isToggle, planClick, readPage, waitForPath } from "@/components/assistant/page-agent";
import { useDodge } from "@/components/assistant/use-dodge";
import { useT } from "@/components/app-locale";
import { AssistantToggle } from "@/components/assistant/assistant-toggle";

const IDEAS = ["Qui ne m'a pas encore payé ?", "Combien j'ai vendu ce mois-ci ?", "Prépare un devis pour…", "Qu'est-ce que j'ai aujourd'hui ?"];
// Écrans plein écran (caisse, cuisine) : pas de bouton flottant par-dessus.
const HIDDEN = ["/app/caisse", "/app/commandes", "/app/borne", "/app/livraison"];
const KEY = "sky-assistant";
const PREFS = "sky-assistant-prefs";
/** « Toujours autoriser » : types d'actions que la personne a autorisés une fois pour toutes (ce navigateur). */
const TRUST = "sky-assistant-trust";
const readTrust = (): string[] => { try { return JSON.parse(localStorage.getItem(TRUST) ?? "[]") as string[]; } catch { return []; } };

/** Reconnaissance vocale du navigateur (Chrome, Edge, Safari) : aucune bibliothèque, aucun coût. */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
const recognitionCtor = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const plain = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, "").replace(/[•*_#]/g, "");

function Rich({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const t = useT();
  return (
    <>
      {text.split("\n").map((line, i) => (
        <p key={i} className={cn(line.trim() ? "" : "h-2")}>
          {segments(line).map((s, k) =>
            s.kind === "link" ? (
              <Link key={k} href={s.href} onClick={onNavigate} className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover">{t(s.text)}</Link>
            ) : s.kind === "bold" ? <strong key={k}>{t(s.text)}</strong> : <span key={k}>{t(s.text)}</span>,
          )}
        </p>
      ))}
    </>
  );
}

/**
 * « Assistance » : un seul bouton en bas à droite, sur toutes les pages. L'IA dit bonjour et aide (questions, et en
 * mode « Piloter » elle fait les changements devant vous, avec validation). Sans solution, elle propose d'appeler
 * l'équipe : la personne confirme, puis la discussion avec un humain continue ici (vue « Équipe »).
 * `mode="support"` (métiers de santé, assistant non autorisé) : seulement l'aide (IA du support puis équipe).
 * Sur téléphone : plein écran, comme une application de messagerie.
 */
export function AssistantPanel({ setup = false, mode = "assistant", firstName = "" }: { setup?: boolean; mode?: "assistant" | "support"; firstName?: string }) {
  const t = useT();
  const router = useRouter();
  const pathname = useSpacePath();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"ia" | "equipe">(mode === "support" ? "equipe" : "ia");
  const [team, setTeam] = useState<{ active: boolean; unread: number }>({ active: false, unread: 0 });
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [action, setAction] = useState<{ token: string; summary: string; tool: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pilot, setPilot] = useState(false);
  const [voice, setVoice] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [gate, setGate] = useState<{ title: string; details: string[]; danger: boolean; key: string | null } | null>(null);
  const [trust, setTrust] = useState<string[]>([]);
  const trustRef = useRef<string[]>([]);
  const remember = (key: string) => {
    const next = Array.from(new Set([...trustRef.current, key]));
    trustRef.current = next;
    setTrust(next);
    try { localStorage.setItem(TRUST, JSON.stringify(next)); } catch {}
  };
  const forget = () => { trustRef.current = []; setTrust([]); try { localStorage.removeItem(TRUST); } catch {} };
  const gateResolve = useRef<((ok: boolean) => void) | null>(null);
  const changes = useRef<string[]>([]);
  const runId = useRef<string | null>(null);
  const run = useRef(0);
  const rec = useRef<Recognition | null>(null);
  const heard = useRef("");
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // La discussion survit à un changement de page (mémoire de l'onglet seulement).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) setTurns(JSON.parse(raw)); // eslint-disable-line react-hooks/set-state-in-effect
      const p = JSON.parse(sessionStorage.getItem(PREFS) ?? "{}") as { pilot?: boolean; voice?: boolean };
      setPilot(!!p.pilot);
      setVoice(!!p.voice);
    } catch {}
    setCanListen(!!recognitionCtor());
    trustRef.current = readTrust();
    setTrust(trustRef.current);
    setCanSpeak("speechSynthesis" in window);
  }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-20))); } catch {} }, [turns]);
  useEffect(() => { try { sessionStorage.setItem(PREFS, JSON.stringify({ pilot, voice })); } catch {} }, [pilot, voice]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, running, action, gate, status]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Réponses de l'équipe : pastille sur le bouton, et la vue « Équipe » s'ouvre quand on clique.
  useEffect(() => {
    let stop = false;
    let timer = 0;
    const peek = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch("/api/support?peek=1", { cache: "no-store" });
          if (r.ok && !stop) setTeam(await r.json());
        } catch {
          /* hors ligne */
        }
      }
      if (!stop) timer = window.setTimeout(peek, open ? 8000 : 20000);
    };
    void peek();
    return () => { stop = true; window.clearTimeout(timer); };
  }, [open]);
  // Ouverture depuis ailleurs : lien « ?assistance=1 » ou évènement « sky-assistance ».
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("sky-assistance", show);
    return () => window.removeEventListener("sky-assistance", show);
  }, []);
  // Le panneau reste chargé d'une page à l'autre : l'adresse est relue à chaque navigation, puis nettoyée (un second clic rouvre, un rechargement non).
  const asked = useSearchParams().get("assistance") === "1";
  useEffect(() => {
    if (!asked) return;
    window.dispatchEvent(new Event("sky-assistance"));
    const u = new URL(location.href);
    u.searchParams.delete("assistance");
    window.history.replaceState(window.history.state, "", u);
  }, [asked]);

  // Toujours avant la sortie : React exige les mêmes appels à chaque affichage, même quand l'assistant est caché.
  const hidden = HIDDEN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const launcher = useDodge(open || hidden);
  if (hidden) return null;

  const say = (s: string) => {
    if (!voice || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(plain(s).slice(0, 1200));
    u.lang = "fr-BE";
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };
  const go = (href: string | null) => {
    if (!href) return;
    router.push(href);
    // Sur téléphone, le panneau cacherait la page : on le replie, la discussion reste là.
    if (window.innerWidth < 640) setOpen(false);
  };

  /** Arrêter : la réponse en cours est ignorée, l'écoute et la lecture s'arrêtent, rien n'est exécuté. */
  const stop = () => {
    run.current++;
    setRunning(false);
    setAction(null);
    setStatus(null);
    gateResolve.current?.(false);
    gateResolve.current = null;
    setGate(null);
    if (runId.current) void stopAssistant(runId.current).catch(() => {});
    runId.current = null;
    rec.current?.abort();
    setListening(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  /** Demande à la personne (carte « À valider ») ; « Arrêter » vaut refus. */
  const ask = (g: { title: string; details: string[]; danger: boolean; key: string | null }) =>
    new Promise<boolean>((resolve) => {
      if (g.key && !g.danger && trustRef.current.includes(g.key)) return resolve(true);
      gateResolve.current = resolve;
      setGate(g);
      setOpen(true);
      say(`${g.title} Validez ou annulez.`);
    });
  const answerGate = (ok: boolean, always = false) => {
    if (ok && always && gate?.key && !gate.danger) remember(gate.key);
    gateResolve.current?.(ok);
    gateResolve.current = null;
    setGate(null);
  };

  /** Exécute dans la page l'outil demandé par l'assistant. */
  const execute = async (call: { name: string; input: Record<string, unknown> }): Promise<unknown> => {
    const i = call.input;
    if (call.name === "ouvrir_page") {
      const href = String(i.lien ?? "");
      setStatus(t("Ouvre la page {p}…", { p: href }));
      router.push(href);
      const ok = await waitForPath(href);
      return ok ? { ok: true, page: location.pathname + location.search } : { erreur: "La page ne s'est pas ouverte (droits ou adresse)." };
    }
    if (call.name === "lire_page") {
      setStatus(t("Lit la page…"));
      await new Promise((r) => setTimeout(r, 300));
      return readPage();
    }
    if (call.name === "remplir") {
      const ref = String(i.repere ?? "");
      const value = String(i.valeur ?? "");
      const tg = isToggle(ref);
      if (tg) {
        const want = /^(oui|yes|true|1|on|activ|coch)/i.test(value.trim());
        if (want !== tg.now) {
          const ok = await ask({ title: `« ${tg.label} » : ${tg.now ? "oui" : "non"} → ${want ? "oui" : "non"}`, details: ["Ce réglage peut s'enregistrer dès le changement."], danger: false, key: "reglages" });
          if (!ok) return { refuse: true, message: "La personne a refusé ce changement." };
        }
      }
      const r = fillField(ref, value);
      if ("ok" in r) {
        setStatus(t("Remplit « {c} »…", { c: r.champ }));
        if (r.avant !== r.apres) changes.current.push(`${r.champ} : ${r.avant || "(vide)"} → ${r.apres || "(vide)"}`);
      }
      await new Promise((res) => setTimeout(res, 450));
      return r;
    }
    if (call.name === "cliquer") {
      const plan = planClick(String(i.repere ?? ""));
      if ("erreur" in plan) return plan;
      if (plan.mode === "forbidden") return { erreur: "Paiements, remboursements, abonnements et mots de passe : la personne le fait elle-même." };
      if (plan.mode === "confirm") {
        const ok = await ask({ title: `Cliquer sur « ${plan.label} » ?`, details: changes.current.length ? changes.current.slice(-12) : ["Aucun champ modifié par l'assistant avant ce clic."], danger: plan.danger, key: plan.danger ? null : "enregistrer" });
        if (!ok) return { refuse: true, message: "La personne a refusé ce clic." };
        changes.current = [];
      }
      setStatus(t("Clique sur « {b} »…", { b: plan.label }));
      return doClick(plan.el);
    }
    return { erreur: "Outil inconnu." };
  };

  const send = async (q: string) => {
    const question = q.trim().slice(0, MAX_TEXT);
    if (!question || running) return;
    const id = ++run.current;
    const next: ChatTurn[] = [...turns, { role: "user", text: question }];
    setTurns(next);
    setText("");
    setError(null);
    setAction(null);
    setRunning(true);
    changes.current = [];
    const fail = { ok: false as const, error: t("Envoi impossible. Vérifiez votre connexion.") };
    let r = await assistantTurn({ history: next, pilot }).catch(() => fail);
    // Boucle : l'assistant demande une action d'écran, on la fait ici, on lui renvoie le résultat.
    while (r.ok && r.kind === "client") {
      if (id !== run.current) return;
      runId.current = r.runId;
      if (r.say) setStatus(r.say.slice(0, 160));
      let result: unknown;
      try {
        result = await execute(r.call);
      } catch {
        result = { erreur: "Action impossible sur cette page." };
      }
      if (id !== run.current) return;
      r = await assistantTurn({ runId: r.runId, result }).catch(() => fail);
    }
    if (id !== run.current) return; // arrêté entre-temps
    runId.current = null;
    setRunning(false);
    setStatus(null);
    if (!r.ok) {
      setError(r.error);
      if (!changes.current.length) { setTurns(next.slice(0, -1)); setText(question); }
      return;
    }
    if (r.kind !== "done") return;
    setTurns([...next, { role: "assistant", text: r.text }]);
    // L'appel à l'équipe est toujours confirmé à la main.
    if (r.pending && r.pending.tool !== "demander_humain" && trustRef.current.includes(`outil:${r.pending.tool}`)) { void decide(true, r.pending); return; }
    if (r.pending) setAction(r.pending);
    say(r.pending ? `${r.text} ${r.pending.summary} Validez ou annulez.` : r.text);
  };

  const decide = async (ok: boolean, forced?: { token: string; summary: string; tool: string }, always = false) => {
    const a = forced ?? action;
    if (!a || confirming) return;
    if (ok && always) remember(`outil:${a.tool}`);
    if (!ok) {
      setAction(null);
      setTurns((x) => [...x, { role: "assistant", text: "Annulé : rien n'a été fait." }]);
      return;
    }
    setConfirming(true);
    const r = await confirmAssistantAction(a.token).catch(() => ({ ok: false as const, error: t("Envoi impossible. Vérifiez votre connexion.") }));
    setConfirming(false);
    setAction(null);
    if (!r.ok) {
      setTurns((x) => [...x, { role: "assistant", text: `Pas fait : ${r.error}` }]);
      return;
    }
    setTurns((x) => [...x, { role: "assistant", text: r.open && !pilot ? `C'est fait : ${r.message} [Ouvrir](${r.open})` : `C'est fait : ${r.message}` }]);
    say(`C'est fait. ${r.message}`);
    if (a.tool === "demander_humain") { setTeam({ active: true, unread: 0 }); setView("equipe"); }
    if (pilot) go(r.open);
  };

  const listen = () => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    const r = new Ctor();
    r.lang = "fr-BE";
    r.interimResults = true;
    r.continuous = false;
    heard.current = "";
    r.onresult = (e) => {
      const all = Array.from(e.results).map((x) => x[0]?.transcript ?? "").join(" ").trim();
      heard.current = all;
      setText(all);
    };
    r.onerror = (e) => { if (e.error === "not-allowed") setError(t("Autorisez le micro dans votre navigateur pour parler à l'assistant.")); };
    r.onend = () => {
      setListening(false);
      if (heard.current.trim()) void send(heard.current);
    };
    rec.current = r;
    setListening(true);
    setError(null);
    r.start();
  };

  const busy = running || listening || speaking || !!gate;

  return (
    <>
      {/* Pas sur les écrans de démarrage (questionnaire, guide) : sur téléphone, il passait devant « Continuer ».
          Sur téléphone : une petite pastille discrète, le texte n'apparaît qu'à partir de la tablette. */}
      {!open && !(pathname.startsWith("/app/demarrer") && !team.unread) ? (
        <button ref={launcher} type="button" data-ai-ignore data-ai-launcher={team.unread || running || action ? "busy" : "idle"} aria-label={t("Assistance")} onClick={() => { setOpen(true); if (team.unread) setView("equipe"); }} className="fixed right-3 bottom-[max(0.75rem,var(--bottom-edge))] z-40 inline-flex size-11 items-center justify-center gap-2 rounded-full border border-border bg-surface/95 text-accent shadow-md backdrop-blur transition-[color,background-color,translate] duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:right-4 sm:bottom-[max(1rem,var(--bottom-edge))] sm:h-12 sm:w-auto sm:border-0 sm:bg-accent sm:px-4 sm:font-medium sm:text-accent-foreground sm:shadow-lg sm:hover:bg-accent-hover print:hidden">
          <LifeBuoy className="size-5" aria-hidden="true" /><span className="hidden sm:inline">{t("Assistance")}</span>
          {team.unread ? <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-danger text-xs font-semibold text-white sm:static" aria-label={t("{n} message(s) de l'équipe", { n: team.unread })}>{team.unread}</span> : running || action ? <span className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-accent sm:static sm:bg-accent-foreground" aria-label={action ? t("Une action attend votre validation") : t("L'assistant travaille")} /> : null}
        </button>
      ) : null}
      {open ? (
        <section data-ai-ignore role="dialog" aria-modal="false" aria-labelledby="ai-title" className={cn("fixed inset-x-0 bottom-0 z-50 flex flex-col bg-surface pb-[var(--bottom-edge)] print:hidden", pilot && view === "ia" && (running || gate) ? "h-[48dvh] rounded-t-2xl border-t border-border shadow-2xl" : "top-0 h-dvh pt-[env(safe-area-inset-top)]", "sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:h-[min(680px,85dvh)] sm:w-[400px] sm:rounded-2xl sm:border sm:border-border sm:pt-0 sm:pb-0 sm:shadow-2xl")}>
          <header className="flex items-center gap-1 border-b border-border px-3 py-2.5">
            {view === "equipe" && mode === "assistant" ? (
              <button type="button" onClick={() => setView("ia")} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Revenir à l'IA")}><ArrowLeft className="size-5" aria-hidden="true" /></button>
            ) : <LifeBuoy className="ml-1 size-5 text-accent" aria-hidden="true" />}
            <h2 id="ai-title" className="ml-1 flex-1 font-semibold">{view === "equipe" && mode === "assistant" ? t("Équipe Skydev") : t("Assistance")}</h2>
            {setup || view !== "ia" ? null : <button type="button" onClick={() => setPilot((p) => !p)} aria-pressed={pilot} title={t("L'assistant ouvre les pages pour vous")} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent", pilot ? "bg-accent text-accent-foreground hover:bg-accent-hover" : "text-muted hover:bg-surface-muted hover:text-text")}>
              <MousePointerClick className="size-4" aria-hidden="true" />{t("Piloter")}
            </button>}
            {canSpeak && view === "ia" ? (
              <button type="button" onClick={() => { setVoice((v) => !v); if (voice) window.speechSynthesis.cancel(); }} aria-pressed={voice} aria-label={voice ? t("Ne plus lire les réponses à voix haute") : t("Lire les réponses à voix haute")} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
                {voice ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
              </button>
            ) : null}
            {turns.length && view === "ia" ? <button type="button" onClick={() => { stop(); setTurns([]); setError(null); }} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Nouvelle discussion")}><Trash2 className="size-4" aria-hidden="true" /></button> : null}
            <button type="button" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Fermer l'assistance")}><X className="size-5" aria-hidden="true" /></button>
          </header>
          {view === "equipe" ? <ProSupportChat autoStart className="min-h-0 flex-1" /> : null}
          {/* Réponse d'un humain non lue : seul moment où l'équipe apparaît ici. */}
          {view === "ia" && team.unread && mode === "assistant" ? (
            <button type="button" onClick={() => setView("equipe")} className="flex min-h-12 items-center justify-between gap-3 border-b border-border bg-accent-soft px-4 py-2 text-left text-sm font-medium text-accent-soft-foreground focus-visible:outline-2 focus-visible:outline-accent"><span>{t("L'équipe Skydev vous a répondu.")}</span><span className="shrink-0 underline">{t("Lire")}</span></button>
          ) : null}
          {view === "ia" && pilot ? <p className="border-b border-border bg-accent-soft px-4 py-2 text-xs text-accent-soft-foreground">{t("Mode pilote : l'assistant ouvre les pages et remplit les champs devant vous. Il vous demande toujours avant d'enregistrer, d'envoyer ou de supprimer, et « Arrêter » coupe tout.")}</p> : null}
          {view === "ia" ? <>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {setup ? (
              <div className="space-y-3">
                <p className="font-medium">{t("Activez l'assistant pour votre entreprise")}</p>
                <p className="text-muted">{t("Il répond à vos questions, prépare devis et factures, et en mode « Piloter » il fait les changements dans Skydev devant vous (horaires, prix, réglages…). Il vous demande toujours avant d'enregistrer. Inclus dans l'abonnement.")}</p>
                <AssistantToggle on={false} />
              </div>
            ) : null}
            {setup ? null : <div className="max-w-[90%] rounded-2xl bg-surface-muted px-3 py-2 leading-relaxed"><p>{firstName ? t("Bonjour {p} ! Comment je peux vous aider ?", { p: firstName }) : t("Bonjour ! Comment je peux vous aider ?")}</p><p className="mt-1 text-muted">{t("Posez une question, demandez-moi de faire quelque chose dans Skydev, ou parlez au micro. Si je ne trouve pas de solution, j'appelle quelqu'un de l'équipe (avec votre accord).")}</p></div>}
            {!setup && !turns.length ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {IDEAS.map((i) => <button key={i} type="button" onClick={() => (i.endsWith("…") ? (setText(i.slice(0, -1)), input.current?.focus()) : void send(i))} className="rounded-full border border-border px-3 py-1.5 text-left hover:border-accent hover:text-accent">{i}</button>)}
                </div>
              </div>
            ) : null}
            {turns.map((tp, i) => (
              <div key={i} className={cn("max-w-[90%] space-y-1 rounded-2xl px-3 py-2 leading-relaxed", tp.role === "user" ? "ml-auto bg-accent text-accent-foreground" : "bg-surface-muted")}>
                {tp.role === "user" ? <p className="whitespace-pre-line">{t(tp.text)}</p> : <Rich text={t(tp.text)} onNavigate={() => window.innerWidth < 640 && setOpen(false)} />}
              </div>
            ))}
            {action ? (
              <div className="rounded-2xl border-2 border-accent bg-surface p-3" role="group" aria-label={t("Action à valider")}>
                <p className="text-xs font-semibold tracking-wide text-accent uppercase">{t("À valider")}</p>
                <p className="mt-1 whitespace-pre-line">{action.summary}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => void decide(true)} disabled={confirming} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 font-medium text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"><Check className="size-4" aria-hidden="true" />{confirming ? t("En cours…") : action.tool === "demander_humain" ? t("Oui, appeler l'équipe") : t("Une fois")}</button>
                  {action.tool === "demander_humain" ? null : <button type="button" onClick={() => void decide(true, undefined, true)} disabled={confirming} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-accent px-3 font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">{t("Toujours")}</button>}
                  <button type="button" onClick={() => void decide(false)} disabled={confirming} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-border-strong px-3 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">{t("Annuler")}</button>
                </div>
              </div>
            ) : null}
            {gate ? (
              <div className={cn("rounded-2xl border-2 bg-surface p-3", gate.danger ? "border-danger" : "border-accent")} role="group" aria-label={t("Action à valider")}>
                <p className={cn("text-xs font-semibold tracking-wide uppercase", gate.danger ? "text-danger" : "text-accent")}>{t("À valider")}</p>
                <p className="mt-1 font-medium">{gate.title}</p>
                {gate.details.length ? <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{gate.details.map((d, k) => <li key={k}>{d}</li>)}</ul> : null}
                {gate.danger ? <p className="mt-1 text-xs text-danger">{t("Suppressions et envois : toujours demandé.")}</p> : null}
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => answerGate(true)} className={cn("inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2", gate.danger ? "bg-danger text-white hover:bg-red-700 focus-visible:outline-danger" : "bg-accent text-accent-foreground hover:bg-accent-hover focus-visible:outline-accent")}><Check className="size-4" aria-hidden="true" />{gate.key && !gate.danger ? t("Une fois") : t("Valider")}</button>
                  {gate.key && !gate.danger ? <button type="button" onClick={() => answerGate(true, true)} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-accent px-3 font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">{t("Toujours")}</button> : null}
                  <button type="button" onClick={() => answerGate(false)} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-border-strong px-3 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{t("Annuler")}</button>
                </div>
              </div>
            ) : null}
            {running && !gate ? <p className="inline-flex items-center gap-2 rounded-2xl bg-surface-muted px-3 py-2 text-muted" role="status"><span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden="true" />{status ?? (pilot ? t("L'assistant s'en occupe…") : t("L'assistant cherche…"))}</p> : null}
            {listening ? <p className="inline-flex items-center gap-2 rounded-2xl bg-danger-soft px-3 py-2 text-danger" role="status"><span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden="true" />{t("Je vous écoute… parlez, puis faites une pause.")}</p> : null}
            {error ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-danger" role="alert">{error}</p> : null}
            <div ref={end} />
          </div>
          {setup ? null : <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="border-t border-border p-3">
            <div className="flex items-end gap-2">
              <label htmlFor="ai-q" className="sr-only">{t("Votre question")}</label>
              <textarea id="ai-q" ref={input} rows={1} value={text} maxLength={MAX_TEXT} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} placeholder={listening ? t("Je vous écoute…") : t("Votre question…")} className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3 py-2.5 text-base sm:text-sm" />
              {canListen && !busy ? (
                <button type="button" onClick={listen} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-strong text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Parler à l'assistant")}><Mic className="size-5" aria-hidden="true" /></button>
              ) : null}
              {busy ? (
                <button type="button" onClick={stop} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-danger px-3 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger" aria-label={t("Arrêter")}><Square className="size-4 fill-current" aria-hidden="true" />{t("Arrêter")}</button>
              ) : (
                <button type="submit" disabled={!text.trim()} className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50" aria-label="Envoyer"><Send className="size-4" aria-hidden="true" /></button>
              )}
            </div>
            <p className="mt-2 text-xs text-muted">
              Réponses générées par une IA (Anthropic). La dictée vocale passe par votre navigateur.
              {trust.length ? <> {t("Autorisé sans demander : {n} type(s) d'action.", { n: trust.length })} <button type="button" onClick={forget} className="font-medium text-accent underline">{t("Toujours me demander")}</button></> : null}
            </p>
          </form>}
          </> : null}
        </section>
      ) : null}
    </>
  );
}
