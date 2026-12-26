"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Copy, Delete, Info, Lock, Maximize, Share, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { LOCKED_PARAM, edgeShortcut, goFullscreen } from "@/lib/kiosk-screen";
import { kioskManager } from "@/server/actions/clock-kiosk";

type Prompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };
/** Les menus portent le nom affiché par la tablette : beaucoup sont réglées en anglais. */
const MENUS = {
  fr: { add: "Sur l'écran d'accueil", ok: "Ajouter", settings: "Réglages", access: "Accessibilité", guided: "Accès guidé", codes: "Réglages des codes", sleep: "Verrouillage auto. de l'écran", never: "Jamais", start: "Démarrer", end: "Fin", aAdd: "Ajouter à l'écran d'accueil", aOk: "Installer", aSettings: "Paramètres", pin: "Épingler" },
  en: { add: "Add to Home Screen", ok: "Add", settings: "Settings", access: "Accessibility", guided: "Guided Access", codes: "Passcode Settings", sleep: "Display Auto-Lock", never: "Never", start: "Start", end: "End", aAdd: "Add to Home screen", aOk: "Install", aSettings: "Settings", pin: "Pin" },
};
const DONE_KEY = (name: string) => (name === "Pointage" ? "sky-borne-bloquee" : `sky-borne-bloquee-${name.toLowerCase()}`);
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BIG = cn("inline-flex min-h-14 items-center justify-center gap-3 rounded-full px-7 text-lg font-semibold transition-colors duration-150", FOCUS);

/**
 * Installer la borne : d'abord l'icône en plein écran, puis le blocage de la tablette. Le guide s'affiche sur la tablette
 * elle-même ; une fois terminé, le bouton « i » le rouvre avec le code d'un responsable. Seul le système peut empêcher de quitter une application (Accès guidé, Épinglage).
 */
export function KioskSetup({ token, name = "Pointage", className }: { token: string; /** Nom de l'icône sur l'écran d'accueil. */ name?: string; className?: string }) {
  const [device, setDevice] = useState<"ipad" | "android" | "pc" | null>(null);
  const [step, setStep] = useState<"install" | "lock" | null>(null);
  const [done, setDone] = useState(false);
  const [ask, setAsk] = useState(false);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const alone = window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    /* eslint-disable react-hooks/set-state-in-effect -- connu seulement dans le navigateur */
    setDevice(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ipad" : /Android/.test(ua) ? "android" : "pc");
    setStep(alone ? "lock" : "install");
    const locked = new URLSearchParams(location.search).has(LOCKED_PARAM);
    try { setDone(locked || (alone && localStorage.getItem(DONE_KEY(name)) === "1")); } catch { setDone(locked); }
    /* eslint-enable react-hooks/set-state-in-effect */
    const ready = (e: Event) => { e.preventDefault(); setPrompt(e as Prompt); };
    window.addEventListener("beforeinstallprompt", ready);
    // Ordinateur : en plein écran, le grand bouton laisse la place au « i ».
    const full = () => setDone(!!document.fullscreenElement || locked);
    document.addEventListener("fullscreenchange", full);
    return () => { window.removeEventListener("beforeinstallprompt", ready); document.removeEventListener("fullscreenchange", full); };
  }, [name]);
  // L'écran reste allumé tant que la borne est affichée (si la tablette le permet).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = () => { if (!document.hidden) void navigator.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { document.removeEventListener("visibilitychange", ask); void lock?.release().catch(() => {}); };
  }, []);

  if (!device || !step) return null;
  const pc = device === "pc";
  const ipad = device === "ipad";
  const m = MENUS[navigator.language.toLowerCase().startsWith("en") ? "en" : "fr"];
  const finish = () => { try { localStorage.setItem(DONE_KEY(name), "1"); } catch {} setOpen(false); setDone(true); };
  const info = async () => { const r = await kioskManager(token, null).catch(() => null); if (r?.ok) setOpen(true); else setAsk(true); };
  const start = async () => {
    if (step === "install" && prompt && !pc) {
      await prompt.prompt().catch(() => {});
      await prompt.userChoice.catch(() => null);
      setPrompt(null);
    }
    setOpen(true);
  };
  return (
    <>
      {done ? <button type="button" onClick={info} className={cn("fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] flex size-14 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-text", FOCUS)} aria-label="Guide pour le responsable"><Info className="size-7" aria-hidden="true" /></button> : <button type="button" onClick={start} className={cn(BIG, className ?? "mt-10", "bg-surface hover:bg-surface-muted")}>
        {step === "install" || pc ? <Maximize className="size-6" aria-hidden="true" /> : <Lock className="size-6" aria-hidden="true" />}
        {pc ? "Mettre en plein écran" : step === "install" ? "Installer en plein écran" : "Bloquer cette tablette"}
      </button>}
      {ask ? <ManagerCode token={token} onClose={() => setAsk(false)} onOk={() => { setAsk(false); setOpen(true); }} /> : null}
      {open ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-background text-left" role="dialog" aria-modal="true" aria-labelledby="borne-titre">
          <div className="mx-auto w-full max-w-2xl px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-12">
            <div className="flex justify-end"><button type="button" autoFocus onClick={() => setOpen(false)} className={cn("flex size-14 items-center justify-center rounded-full bg-surface transition-colors hover:bg-surface-muted", FOCUS)} aria-label="Fermer"><X className="size-6" aria-hidden="true" /></button></div>
            {pc ? <PcGuide path={`/${name === "Pointage" ? "pointage" : "borne"}/${token}`} name={name} onClose={() => setOpen(false)} /> : step === "install" ? (
              <>
                <h2 id="borne-titre" className="text-3xl font-bold tracking-tight">Installer la borne</h2>
                <p className="mt-2 text-lg text-muted">Elle s&apos;ouvrira en plein écran, sans adresse ni onglets.</p>
                <Steps items={ipad ? [
                  <>Dans Safari, touchez le bouton Partager <Share className="inline size-6 align-text-bottom" aria-hidden="true" />.</>,
                  <>Touchez <b>{m.add}</b>, puis <b>{m.ok}</b>.</>,
                  <>Quittez Safari et ouvrez la nouvelle icône <b>{name}</b>.</>,
                ] : [
                  <>Ouvrez le menu du navigateur (les trois points).</>,
                  <>Touchez <b>{m.aAdd}</b>, puis <b>{m.aOk}</b>.</>,
                  <>Quittez le navigateur et ouvrez la nouvelle icône <b>{name}</b>.</>,
                ]} />
                <p className="mt-6 text-lg text-muted">Touchez ensuite « Bloquer cette tablette » dans la borne pour terminer.</p>
              </>
            ) : (
              <>
                <h2 id="borne-titre" className="text-3xl font-bold tracking-tight">Bloquer la tablette</h2>
                <p className="mt-2 text-lg text-muted">Personne ne pourra quitter la borne sans votre code.</p>
                <h3 className="mt-8 text-xl font-semibold">Une seule fois</h3>
                <Steps items={ipad ? [
                  <>Ouvrez <b>{m.settings}</b>, <b>{m.access}</b>, puis <b>{m.guided}</b>, et activez cette fonction.</>,
                  <>Touchez <b>{m.codes}</b> et choisissez un code connu de vous seul.</>,
                  <>Touchez <b>{m.sleep}</b> et choisissez <b>{m.never}</b>.</>,
                ] : [
                  <>Ouvrez <b>{m.aSettings}</b> et cherchez <b>{m.pin}</b>.</>,
                  <>Activez l&apos;épinglage, et l&apos;option qui demande le code pour en sortir.</>,
                ]} />
                <h3 className="mt-8 text-xl font-semibold">Pour bloquer</h3>
                <Steps items={ipad ? [
                  <>Revenez dans la borne <b>{name}</b>.</>,
                  <>Appuyez <b>trois fois de suite, vite,</b> sur le bouton de l&apos;iPad montré en couleur. C&apos;est un vrai bouton de la tablette, pas un bouton affiché à l&apos;écran.<IpadButtons /></>,
                  <>Touchez <b>{m.start}</b>.</>,
                ] : [
                  <>Revenez dans la borne <b>{name}</b>, puis affichez les applications récentes.</>,
                  <>Touchez l&apos;icône de {name}, puis <b>{m.pin}</b>.</>,
                ]} />
                <div className="mt-8 rounded-[22px] bg-surface p-5 text-lg sm:p-6">
                  <p className="font-semibold">Pour débloquer</p>
                  <p className="mt-1 text-muted">{ipad ? `Appuyez encore trois fois sur ce même bouton de l'iPad, saisissez votre code, puis touchez « ${m.end} ».` : "Faites le geste indiqué par la tablette, puis saisissez son code."}</p>
                </div>
                <h3 className="mt-8 text-xl font-semibold">Si cela ne fonctionne pas</h3>
                <ul className="mt-4 space-y-4 rounded-[22px] bg-surface p-5 text-lg leading-relaxed sm:p-6">
                  {ipad ? (
                    <>
                      <li><b>Rien ne se passe, ou l&apos;écran s&apos;éteint :</b> vérifiez que l&apos;interrupteur « {m.guided} » est vert dans les réglages, puis appuyez plus vite. Si rien ne change, éteignez et rallumez l&apos;iPad.</li>
                      <li><b>Un menu s&apos;affiche :</b> touchez « {m.guided} ».</li>
                      <li><b>L&apos;iPad se bloque sur une autre application :</b> ouvrez d&apos;abord la borne {name}, puis appuyez trois fois sur le bouton de l&apos;iPad.</li>
                    </>
                  ) : <li><b>« {m.pin} » n&apos;apparaît pas :</b> vérifiez que l&apos;épinglage est activé dans les paramètres. Le nom du menu change selon la marque de la tablette.</li>}
                </ul>
                <button type="button" onClick={finish} className={cn(BIG, "mt-8 w-full bg-accent text-accent-foreground hover:bg-accent-hover")}>C&apos;est fait</button>
                <p className="mt-3 text-center text-base text-muted">Pour retrouver ce guide : le bouton « i » en bas à droite de la borne, avec le code de pointage du responsable.</p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return <ol className="mt-4 space-y-3">{items.map((x, i) => <li key={i} className="flex items-start gap-4 rounded-[22px] bg-surface p-5 text-lg leading-relaxed"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-foreground" aria-hidden="true">{i + 1}</span><span className="min-w-0 pt-0.5">{x}</span></li>)}</ol>;
}

/** Code de pointage d'un responsable, sur un pavé de chiffres (le clavier peut être coupé sur une tablette bloquée). */
function ManagerCode({ token, onOk, onClose }: { token: string; onOk: () => void; onClose: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await kioskManager(token, pin).catch(() => ({ ok: false, error: "Pas de connexion. Vérifiez le Wi-Fi de la tablette, puis réessayez." }));
      if (r.ok) return onOk();
      setPin("");
      setError(r.error ?? "Code incorrect.");
    });
  const key = cn("flex h-16 items-center justify-center rounded-2xl bg-surface-muted text-2xl font-semibold transition-colors duration-150 hover:bg-border disabled:opacity-50", FOCUS);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background p-4" role="dialog" aria-modal="true" aria-labelledby="resp-titre">
      <div className="w-full max-w-md rounded-[22px] bg-surface p-6 text-center">
        <h2 id="resp-titre" className="text-2xl font-bold tracking-tight">Réservé au responsable</h2>
        <p className={cn("mt-2 min-h-14 text-lg", error ? "font-medium text-danger" : "text-muted")} role={error ? "alert" : undefined}>{error ?? "Saisissez votre code de pointage pour ouvrir le guide."}</p>
        <div className="mt-3 flex h-5 items-center justify-center gap-4" role="status" aria-label={`${pin.length} chiffres saisis`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={cn("size-5 rounded-full", i < pin.length ? "bg-accent" : "bg-border-strong/60", pending && "animate-pulse")} />)}
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} type="button" disabled={pending} className={key} onClick={() => { setError(null); setPin((p) => (p.length < 6 ? p + d : p)); }}>{d}</button>)}
          <button type="button" disabled={pending || !pin} className={key} onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Effacer le dernier chiffre"><Delete className="size-7" aria-hidden="true" /></button>
          <button type="button" disabled={pending} className={key} onClick={() => { setError(null); setPin((p) => (p.length < 6 ? p + "0" : p)); }}>0</button>
          <button type="button" disabled={pending || pin.length < 4} className={cn(key, "bg-accent text-accent-foreground hover:bg-accent-hover")} onClick={send} aria-label="Valider"><Check className="size-7" strokeWidth={2.5} aria-hidden="true" /></button>
        </div>
        <button type="button" onClick={onClose} className={cn(BIG, "mt-5 w-full hover:bg-surface-muted")}>Retour à la borne</button>
      </div>
    </div>
  );
}

/** Les deux sortes d'iPad, avec le bouton à utiliser en couleur. */
function IpadButtons() {
  const body = "fill-background stroke-border-strong";
  return (
    <span className="mt-4 grid grid-cols-2 gap-4 text-center text-base text-muted">
      <span className="flex flex-col items-center gap-2">
        <svg viewBox="0 0 120 150" className="h-36" aria-hidden="true">
          <rect x="72" y="9" width="26" height="9" rx="4" className="fill-accent" />
          <circle cx="85" cy="13" r="12" className="animate-ping fill-accent/30 motion-reduce:animate-none" style={{ transformOrigin: "85px 13px" }} />
          <rect x="12" y="16" width="96" height="128" rx="12" strokeWidth="3" className={body} />
          <rect x="21" y="25" width="78" height="110" rx="4" className="fill-surface" />
        </svg>
        <span>iPad sans bouton rond : <b className="text-text">le bouton qui l&apos;éteint, en haut sur le bord</b></span>
      </span>
      <span className="flex flex-col items-center gap-2">
        <svg viewBox="0 0 120 150" className="h-36" aria-hidden="true">
          <rect x="12" y="6" width="96" height="138" rx="12" strokeWidth="3" className={body} />
          <rect x="21" y="19" width="78" height="100" rx="3" className="fill-surface" />
          <circle cx="60" cy="131" r="12" className="animate-ping fill-accent/30 motion-reduce:animate-none" style={{ transformOrigin: "60px 131px" }} />
          <circle cx="60" cy="131" r="8" className="fill-accent" />
        </svg>
        <span>iPad avec un bouton rond : <b className="text-text">ce bouton rond, sous l&apos;écran</b></span>
      </span>
    </span>
  );
}

/** Ordinateur : plein écran tout de suite, ou vrai blocage avec le mode kiosque de Windows (éditions Professionnel et supérieures). */
function PcGuide({ path, name, onClose }: { path: string; name: string; onClose: () => void }) {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const url = `${location.origin}${path}?${LOCKED_PARAM}=1`;
  const en = navigator.language.toLowerCase().startsWith("en");
  const w = en ? { settings: "Settings", accounts: "Accounts", others: "Other users", kiosk: "Set up a kiosk", go: "Get started", fresh: "New", link: "Shortcut" } : { settings: "Paramètres", accounts: "Comptes", others: "Autres utilisateurs", kiosk: "Borne", go: "Prise en main", fresh: "Nouveau", link: "Raccourci" };
  const copy = (text: string, ok: string) => navigator.clipboard.writeText(text).then(() => setNote({ ok: true, text: ok }), () => setNote({ ok: false, text: "Copie impossible. Autorisez le presse-papiers dans le navigateur, puis réessayez." }));
  const small = cn("mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface-muted px-5 text-base font-semibold transition-colors hover:bg-border", FOCUS);
  return (
    <>
      <h2 id="borne-titre" className="text-3xl font-bold tracking-tight">La borne sur un ordinateur</h2>
      <button type="button" onClick={() => goFullscreen().then(onClose, () => setNote({ ok: false, text: "Ce navigateur refuse le plein écran. Utilisez Chrome ou Edge, ou appuyez sur F11." }))} className={cn(BIG, "mt-6 w-full bg-accent text-accent-foreground hover:bg-accent-hover")}><Maximize className="size-6" aria-hidden="true" />Plein écran maintenant</button>
      <p className="mt-3 text-lg text-muted">Pour en sortir, maintenez la touche Échap. Le plein écran cache le reste, mais n&apos;empêche pas une personne de quitter la borne avec le clavier.</p>
      {note ? <p className={cn("sticky top-4 z-10 mt-4 rounded-2xl px-5 py-4 text-lg", note.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={note.ok ? "status" : "alert"}>{note.text}</p> : null}

      <h3 className="mt-10 text-2xl font-bold tracking-tight">Bloquer vraiment l&apos;ordinateur</h3>
      <p className="mt-1 text-lg text-muted">Avec Windows Professionnel, Entreprise ou Éducation (à vérifier dans <b>{w.settings}</b>, <b>{en ? "System" : "Système"}</b>, <b>{en ? "About" : "Informations système"}</b>). Au démarrage de cette session, seule la borne s&apos;ouvre.</p>
      <Steps items={[
        <>Copiez le lien de la borne.<br /><button type="button" className={small} onClick={() => copy(url, "Lien copié.")}><Copy className="size-5" aria-hidden="true" />Copier le lien</button></>,
        <>Vérifiez que votre session Windows a un <b>mot de passe</b> : c&apos;est lui qui protège l&apos;ordinateur.</>,
        <>Ouvrez <b>{w.settings}</b>, <b>{w.accounts}</b>, puis <b>{w.others}</b>.</>,
        <>À côté de <b>{w.kiosk}</b>{en ? null : <> (ou <b>Configurer un kiosque</b>, selon la version de Windows)</>}, cliquez sur <b>{w.go}</b> et donnez le nom <b>{name}</b>.</>,
        <>Choisissez <b>Microsoft Edge</b>, puis l&apos;affichage du site en plein écran (pas le navigateur public), et collez le lien.</>,
        <>Déconnectez-vous de Windows et ouvrez la session <b>{name}</b>.</>,
      ]} />
      <div className="mt-6 rounded-[22px] bg-surface p-5 text-lg sm:p-6"><p className="font-semibold">Pour débloquer</p><p className="mt-1 text-muted">Appuyez sur Ctrl + Alt + Suppr, puis ouvrez votre session avec votre mot de passe.</p></div>

      <h3 className="mt-10 text-2xl font-bold tracking-tight">Windows Famille ou Mac</h3>
      <p className="mt-1 text-lg text-muted">Ces ordinateurs ne proposent pas ce blocage. Utilisez le plein écran et, avec un écran tactile, rangez le clavier et la souris.</p>
      <p className="mt-3 text-lg text-muted">Sur Windows Famille, un raccourci ouvre la borne directement en plein écran :</p>
      <Steps items={[
        <>Copiez le raccourci.<br /><button type="button" className={small} onClick={() => copy(edgeShortcut(url), "Raccourci copié.")}><Copy className="size-5" aria-hidden="true" />Copier le raccourci</button></>,
        <>Sur le bureau, faites un clic droit, puis <b>{w.fresh}</b> et <b>{w.link}</b>.</>,
        <>Collez-le, donnez le nom <b>{name}</b>, puis ouvrez-le. Pour le fermer : Alt + F4.</>,
      ]} />
    </>
  );
}

/** Écran des numéros (télévision, ordinateur) : un bouton discret, absent une fois en plein écran. */
export function FullscreenButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(document.fullscreenEnabled && !document.fullscreenElement && !window.matchMedia("(display-mode: fullscreen)").matches && !new URLSearchParams(location.search).has(LOCKED_PARAM));
    on();
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return show ? <button type="button" onClick={() => void goFullscreen().catch(() => {})} className={cn(BIG, "min-h-12 bg-surface px-5 text-base hover:bg-surface-muted")}><Maximize className="size-5" aria-hidden="true" />Plein écran</button> : null;
}
