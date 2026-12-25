"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BellRing, Check, Clock, Copy, ExternalLink, ImagePlus, ListChecks, MessageCircle, Palette, PartyPopper, QrCode, ShieldCheck, Sparkles } from "lucide-react";
import type { BookingTheme } from "@/db/schema";
import type { FullTheme } from "@/lib/booking-theme";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { saveTheme } from "@/server/actions/booking-page";
import { importServices } from "@/server/actions/service-import";
import { saveWeeklyHours } from "@/server/actions/schedule";
import { saveReminderChoice } from "@/server/actions/sms";
import { markRdvSetupDone } from "@/server/actions/business";
import { cn } from "@/lib/cn";

type Design = { key: string; name: string; swatch: [string, string]; theme: Partial<BookingTheme> };
type Svc = { name: string; durationMin: number; priceCents: number | null; description?: string };
type Day = { start: string; end: string } | null;

const STEPS = [
  { title: "Le style", icon: Palette },
  { title: "Prestations", icon: ListChecks },
  { title: "Horaires", icon: Clock },
  { title: "Oublis et annulations", icon: ShieldCheck },
  { title: "En ligne", icon: PartyPopper },
] as const;
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<number, string> = { 0: "Dimanche", 1: "Lundi", 2: "Mardi", 3: "Mercredi", 4: "Jeudi", 5: "Vendredi", 6: "Samedi" };
const euros = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ",").replace(",00", ""));

/** Guide « Ma page de rendez-vous » : chaque étape enregistre tout de suite, on peut revenir en arrière ou passer. */
export function RdvSetup({ who, theme, designs, existing, suggestions, week, url, previewPath, canDesign, canHours, initialStep = 0, reminders, auto = false }: { auto?: boolean;
  who: string; theme: FullTheme; designs: Design[]; existing: Svc[]; suggestions: Svc[]; week: Record<number, Day>; url: string; previewPath: string; canDesign: boolean; canHours: boolean; initialStep?: number; reminders: { whatsapp: boolean; delayHours: number; waAvailable: boolean; canEdit: boolean };
}) {
  const router = useRouter();
  const [step, setStep] = useState(initialStep);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [design, setDesign] = useState<string | null>(designs.find((d) => d.theme.accentColor === theme.accentColor && d.theme.pageBg === theme.pageBg)?.key ?? null);
  const [frameKey, setFrameKey] = useState(0);
  const [picked, setPicked] = useState<Svc[]>(existing.length ? [] : suggestions);
  const [hasServices, setHasServices] = useState(existing.length);
  const [days, setDays] = useState<Record<number, Day>>(week);
  const [copied, setCopied] = useState(false);
  const [wa, setWa] = useState(reminders.whatsapp);
  const [delay, setDelay] = useState(reminders.delayHours);
  const [remSaved, setRemSaved] = useState(false);
  const saveRem = (next: { whatsapp: boolean; delayHours: number }) => {
    setWa(next.whatsapp); setDelay(next.delayHours); setRemSaved(false);
    start(async () => { const r = await saveReminderChoice(next); if (!r.ok) { setWa(reminders.whatsapp); setMsg({ ok: false, text: r.error }); } else setRemSaved(true); });
  };

  const go = (n: number) => { setMsg(null); setStep(n); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, next?: number) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setMsg({ ok: false, text: r.error ?? "Une erreur est survenue, réessayez." });
      if (next != null) go(next);
    });

  const pickDesign = (d: Design) => {
    setDesign(d.key);
    run(async () => { const r = await saveTheme({ ...theme, ...d.theme, texts: theme.texts }); if (r.ok) setFrameKey((k) => k + 1); return r; });
  };
  const saveServices = () => {
    const list = picked.filter((s) => s.name.trim().length >= 2);
    if (!list.length) return go(2);
    run(async () => {
      const r = await importServices(list.map((s) => ({ name: s.name.trim(), description: s.description ?? "", category: "", durationMin: s.durationMin, priceCents: s.priceCents })));
      if (r.ok) { setHasServices((n) => n + list.length); setPicked([]); setFrameKey((k) => k + 1); }
      return r.ok ? { ok: true } : { ok: false, error: r.error };
    }, 2);
  };
  const saveHours = () =>
    run(async () => {
      const w: Record<string, { start: string; end: string }[]> = {};
      for (const d of DAYS) { const v = days[d]; if (v) w[String(d)] = [{ start: v.start, end: v.end }]; }
      const r = await saveWeeklyHours(null, w);
      return r.ok ? { ok: true } : { ok: false, error: "error" in r ? String(r.error) : undefined };
    }, 3);
  const finish = () => run(async () => { await markRdvSetupDone(); return { ok: true }; }, 4);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* le lien reste affiché */ } };

  const setPick = (i: number, patch: Partial<Svc>) => setPicked((l) => l.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const preview = `${previewPath}?apercu=1&v=${frameKey}`;

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-sm font-medium text-accent">Ma page de rendez-vous · environ 10 minutes</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{STEPS[step]!.title === "En ligne" ? "Votre page est en ligne" : `Étape ${step + 1} sur 5 : ${STEPS[step]!.title.toLowerCase()}`}</h1>

      {auto && step <= 2 && !existing.length ? (
        <Link href="/app/demarrer/rdv/auto" className="group mt-4 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent-soft p-4 transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground" aria-hidden="true"><Sparkles className="size-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">Gagnez du temps : nous le faisons pour vous</span><span className="block text-sm text-muted">Envoyez une photo de vos tarifs : vos prestations, vos horaires et votre présentation sont préparés. Il ne vous reste qu&apos;à relire.</span></span>
          <ArrowRight className="size-5 shrink-0 text-accent transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      ) : null}

      <ol className="mt-5 flex gap-1.5" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex-1">
            <button type="button" onClick={() => go(i)} className="group w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-current={i === step ? "step" : undefined}>
              <span className={cn("block h-1.5 rounded-full transition-colors", i < step ? "bg-success" : i === step ? "bg-accent" : "bg-surface-muted")} />
              <span className={cn("mt-1.5 hidden text-xs font-medium sm:block", i === step ? "text-text" : "text-muted")}>{i + 1}. {s.title}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className={cn("mt-6 grid gap-6", step === 0 || step === 4 ? "lg:grid-cols-[1fr_360px]" : "")}>
        <div className="min-w-0">
          {step === 0 ? (
            <Card className="p-5 sm:p-6">
              <p className="text-[15px] text-muted">Choisissez l&apos;ambiance de votre page : elle change tout de suite. Vous pourrez tout ajuster plus tard (couleurs, police, photo).</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {designs.map((d) => (
                  <button key={d.key} type="button" disabled={!canDesign || pending} onClick={() => pickDesign(d)} aria-pressed={design === d.key}
                    className={cn("flex items-center gap-4 rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed", design === d.key ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong")}>
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-black/5 text-xl font-semibold" style={{ background: d.swatch[1], color: d.swatch[0], fontFamily: d.theme.font }}>Aa</span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{d.name}</span><span className="mt-1 flex gap-1.5" aria-hidden="true"><span className="size-4 rounded-full" style={{ background: d.swatch[0] }} /><span className="size-4 rounded-full border border-black/10" style={{ background: d.swatch[1] }} /></span></span>
                    {design === d.key ? <Check className="size-5 text-accent" aria-hidden="true" /> : null}
                  </button>
                ))}
              </div>
              {!canDesign ? <p className="mt-3 text-sm text-muted">Le style de la page est réglé par le responsable.</p> : null}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button onClick={() => go(1)} icon={<ArrowRight className="size-4" aria-hidden="true" />}>Continuer</Button>
                <Link href="/app/page-de-reservation/apparence" target="_blank" className="text-sm font-medium text-accent hover:underline">Tout personnaliser moi-même</Link>
              </div>
            </Card>
          ) : null}

          {step === 1 ? (
            <Card className="p-5 sm:p-6">
              <p className="text-[15px] text-muted">Ce que vos {who} peuvent réserver, avec la durée et le prix. Le prix est facultatif.</p>
              {hasServices ? <p className="mt-3 flex items-center gap-2 text-sm font-medium text-success"><Check className="size-4" aria-hidden="true" />{hasServices} prestation{hasServices > 1 ? "s" : ""} déjà en ligne.</p> : null}
              {picked.length ? (
                <>
                  <p className="mt-4 text-sm font-medium">{existing.length ? "D'autres idées à ajouter :" : "Voici nos suggestions, que vous pouvez modifier librement :"}</p>
                  <ul className="mt-3 space-y-2">
                    {picked.map((s, i) => (
                      <li key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_110px_110px_auto] sm:items-center">
                        <input aria-label="Nom" value={s.name} onChange={(e) => setPick(i, { name: e.target.value })} className="col-span-2 h-11 rounded-lg border border-border bg-surface px-3 text-sm sm:col-span-1" />
                        <label className="flex items-center gap-1.5 text-sm"><input aria-label="Durée en minutes" inputMode="numeric" value={s.durationMin} onChange={(e) => setPick(i, { durationMin: Math.max(5, Math.min(720, Number(e.target.value.replace(/\D/g, "")) || 5)) })} className="h-11 w-full rounded-lg border border-border bg-surface px-3" /><span className="text-muted">min</span></label>
                        <label className="flex items-center gap-1.5 text-sm"><input aria-label="Prix en euros" inputMode="decimal" value={euros(s.priceCents)} placeholder="—" onChange={(e) => { const v = e.target.value.replace(",", ".").replace(/[^\d.]/g, ""); setPick(i, { priceCents: v ? Math.round(Number(v) * 100) : null }); }} className="h-11 w-full rounded-lg border border-border bg-surface px-3" /><span className="text-muted">€</span></label>
                        <button type="button" onClick={() => setPicked((l) => l.filter((_, k) => k !== i))} className="h-11 rounded-lg px-3 text-sm text-muted hover:bg-surface-muted hover:text-danger" aria-label={`Retirer ${s.name}`}>Retirer</button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-3 text-sm">
                <button type="button" onClick={() => setPicked((l) => [...l, { name: "", durationMin: 60, priceCents: null }])} className="font-medium text-accent hover:underline">+ Ajouter une prestation</button>
                <Link href="/app/prestations/importer?guide=1" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"><ImagePlus className="size-4" aria-hidden="true" />Vos prestations sont ailleurs ? Importez-les depuis des captures d&apos;écran</Link>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => go(0)} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>Retour</Button>
                <Button onClick={saveServices} loading={pending} disabled={!hasServices && !picked.some((s) => s.name.trim().length >= 2)} icon={<ArrowRight className="size-4" aria-hidden="true" />}>{picked.length ? "Enregistrer et continuer" : "Continuer"}</Button>
              </div>
            </Card>
          ) : null}

          {step === 2 ? (
            <Card className="p-5 sm:p-6">
              <p className="text-[15px] text-muted">Les jours et heures où l&apos;on peut réserver. Pour un congé ou une pause, vous bloquerez simplement le créneau dans l&apos;agenda.</p>
              <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                {DAYS.map((d) => {
                  const v = days[d];
                  return (
                    <li key={d} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <label className="flex w-36 items-center gap-2.5 text-sm font-medium"><input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!v} disabled={!canHours} onChange={(e) => setDays((w) => ({ ...w, [d]: e.target.checked ? { start: "09:00", end: "18:00" } : null }))} />{DAY_LABEL[d]}</label>
                      {v ? (
                        <span className="flex items-center gap-2 text-sm">
                          <input type="time" aria-label={`${DAY_LABEL[d]} : début`} value={v.start} disabled={!canHours} onChange={(e) => setDays((w) => ({ ...w, [d]: { ...v, start: e.target.value } }))} className="h-10 rounded-lg border border-border bg-surface px-2" />
                          à
                          <input type="time" aria-label={`${DAY_LABEL[d]} : fin`} value={v.end} disabled={!canHours} onChange={(e) => setDays((w) => ({ ...w, [d]: { ...v, end: e.target.value } }))} className="h-10 rounded-lg border border-border bg-surface px-2" />
                        </span>
                      ) : <span className="text-sm text-muted">Fermé</span>}
                    </li>
                  );
                })}
              </ul>
              <Link href="/app/horaires" target="_blank" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">Une pause midi, plusieurs plages par jour ? Horaires détaillés</Link>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => go(1)} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>Retour</Button>
                <Button onClick={() => (canHours ? saveHours() : go(3))} loading={pending} icon={<ArrowRight className="size-4" aria-hidden="true" />}>Enregistrer et continuer</Button>
              </div>
            </Card>
          ) : null}

          {step === 3 ? (
            <Card className="p-5 sm:p-6">
              <ul className="space-y-4">
                <li className="rounded-xl border border-border p-4">
                  <div className="flex gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success"><BellRing className="size-5" aria-hidden="true" /></span>
                    <div className="min-w-0"><p className="font-semibold">Confirmations et rappels automatiques</p><p className="mt-1 text-sm text-muted">Chaque {who === "patients" ? "patient" : "client"} reçoit sa confirmation et un rappel, sans rien faire. Il peut annuler ou déplacer lui-même, en ligne.</p></div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="Par où envoyer">
                    <div className="flex min-h-14 items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft px-3">
                      <Check className="size-5 text-accent" aria-hidden="true" />
                      <span><span className="block text-sm font-semibold">Par e-mail</span><span className="block text-xs text-muted">Toujours activé, gratuit</span></span>
                    </div>
                    <button type="button" role="switch" aria-checked={wa} disabled={!reminders.waAvailable || !reminders.canEdit || pending} onClick={() => saveRem({ whatsapp: !wa, delayHours: delay })}
                      className={cn("flex min-h-14 items-center gap-3 rounded-xl border px-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60", wa ? "border-accent/40 bg-accent-soft" : "border-border hover:border-border-strong")}>
                      <span aria-hidden="true" className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150", wa ? "bg-accent" : "bg-border-strong")}><span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150", wa ? "translate-x-5" : "translate-x-0.5")} /></span>
                      <span><span className="block text-sm font-semibold">Aussi par WhatsApp</span><span className="block text-xs text-muted">{reminders.waAvailable ? "30 messages par mois inclus. Ensuite : vos crédits, ou l'e-mail" : "Bientôt disponible"}</span></span>
                    </button>
                  </div>
                  {reminders.waAvailable && wa ? (
                    <p className="mt-2 text-xs text-muted">
                      Plus de 30 messages par mois ? Ajoutez des crédits (0,06 € par message) : les rappels continuent sur WhatsApp au lieu de passer par e-mail.{" "}
                      <a href="/app/reglages/sms" target="_blank" rel="noreferrer" className="font-medium text-accent underline hover:text-accent-hover">Ajouter des crédits</a>
                    </p>
                  ) : null}
                  <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Rappel envoyé</span>
                    <select value={delay} disabled={!reminders.canEdit || pending} onChange={(e) => saveRem({ whatsapp: wa, delayHours: Number(e.target.value) })} className="h-10 rounded-lg border border-border bg-surface px-2">
                      <option value={2}>2 h avant</option><option value={12}>12 h avant</option><option value={24}>24 h avant (la veille)</option><option value={48}>48 h avant</option>
                    </select>
                    {remSaved ? <span className="inline-flex items-center gap-1 text-success"><Check className="size-4" aria-hidden="true" />Enregistré</span> : null}
                  </label>
                </li>
                <li className="flex gap-3 rounded-xl border border-border p-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground"><ShieldCheck className="size-5" aria-hidden="true" /></span>
                  <div><p className="font-semibold">Limitez les annulations de dernière minute</p><p className="mt-1 text-sm text-muted">Demandez une carte en garantie ou le paiement à la réservation, avec votre règle (par exemple 50 % si on annule moins de 24 h avant). Le client accepte cette règle lors de la réservation. En cas d&apos;annulation tardive ou d&apos;absence, le montant est prélevé automatiquement.</p>
                    <Link href="/app/reglages/paiements" target="_blank" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">Activer (5 minutes)<ArrowRight className="size-3.5" aria-hidden="true" /></Link></div>
                </li>
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => go(2)} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>Retour</Button>
                <Button onClick={finish} loading={pending} icon={<ArrowRight className="size-4" aria-hidden="true" />}>Voir ma page en ligne</Button>
              </div>
            </Card>
          ) : null}

          {step === 4 ? (
            <Card className="p-5 sm:p-6">
              <p className="text-[15px]">Vos {who} peuvent déjà réserver. Partagez ce lien sur tous vos supports de communication :</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input readOnly value={url} aria-label="Lien de votre page" className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface-muted px-3 text-sm" onFocus={(e) => e.currentTarget.select()} />
                <Button onClick={copy} icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}>{copied ? "Copié" : "Copier le lien"}</Button>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold hover:bg-surface-muted"><ExternalLink className="size-4" aria-hidden="true" />Voir ma page</a>
                <a href={`https://wa.me/?text=${encodeURIComponent(`Vous pouvez maintenant réserver en ligne : ${url}`)}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold hover:bg-surface-muted"><MessageCircle className="size-4" aria-hidden="true" />Envoyer par WhatsApp</a>
                <Link href="/app/page-de-reservation/partager" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong px-3 text-sm font-semibold hover:bg-surface-muted"><QrCode className="size-4" aria-hidden="true" />QR code et Google</Link>
              </div>
              <p className="mt-4 text-sm text-muted">Astuce : mettez-le dans votre bio Instagram, sur votre fiche Google et dans votre signature d&apos;email.</p>
              <div className="mt-6 rounded-xl bg-surface-muted p-4">
                <p className="font-semibold">Et ensuite ?</p>
                <p className="mt-1 text-sm text-muted">Vos rendez-vous arrivent dans l&apos;agenda. Cliquez sur un créneau libre pour en ajouter un vous-même, ou sur un rendez-vous pour le déplacer, l&apos;annuler ou noter une absence.</p>
                <ButtonLink href="/app/agenda" className="mt-3" icon={<ArrowRight className="size-4" aria-hidden="true" />}>Ouvrir mon agenda</ButtonLink>
              </div>
            </Card>
          ) : null}
          {msg ? <p role="status" className={cn("mt-3 text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
        </div>

        {step === 0 || step === 4 ? (
          <aside className="hidden lg:block" aria-label="Aperçu de votre page">
            <div className="sticky top-6 overflow-hidden rounded-[2rem] border-[8px] border-text bg-surface shadow-xl">
              <iframe key={frameKey} src={preview} title="Aperçu de votre page" className="h-[640px] w-full" />
            </div>
            <p className="mt-2 text-center text-xs text-muted">Votre page, telle que vos {who} la voient.</p>
          </aside>
        ) : null}
      </div>
      {step < 4 ? <p className="mt-6 text-center text-sm text-muted"><button type="button" onClick={() => { router.push("/app"); }} className="hover:text-text hover:underline">Finir plus tard</button></p> : null}
    </div>
  );
}
