"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import type { AutoDraft, DraftDay } from "@/lib/auto-setup";
import { autoSetupScan, saveAutoProfile } from "@/server/actions/auto-setup";
import { saveWeeklyHours } from "@/server/actions/schedule";
import { importServices } from "@/server/actions/service-import";

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<number, string> = { 0: "Dimanche", 1: "Lundi", 2: "Mardi", 3: "Mercredi", 4: "Jeudi", 5: "Vendredi", 6: "Samedi" };
const DEFAULT_WEEK: Record<number, DraftDay> = { 1: { start: "09:00", end: "18:00" }, 2: { start: "09:00", end: "18:00" }, 3: { start: "09:00", end: "18:00" }, 4: { start: "09:00", end: "18:00" }, 5: { start: "09:00", end: "18:00" }, 6: null, 0: null };

type Svc = { name: string; description: string; category: string; durationMin: number; price: string; uncertain: boolean };
type Current = { description: string; street: string; postalCode: string; city: string };

const card = "rounded-2xl border border-border bg-surface p-5 sm:p-6";

/** Le professionnel donne ses tarifs (photos) et/ou son site ; on prépare tout, il relit un seul écran, puis on enregistre. */
export function AutoSetup({ canHours, canProfile, current }: { canHours: boolean; canProfile: boolean; current: Current }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scanning, startScan] = useTransition();
  const [saving, startSave] = useTransition();
  // Brouillon à relire
  const [ready, setReady] = useState(false);
  const [svcs, setSvcs] = useState<Svc[]>([]);
  const [week, setWeek] = useState<Record<number, DraftDay>>(DEFAULT_WEEK);
  const [hoursFound, setHoursFound] = useState(false);
  const [desc, setDesc] = useState(current.description);
  const [addr, setAddr] = useState({ street: current.street, postalCode: current.postalCode, city: current.city });
  const [phone, setPhone] = useState("");

  const load = (d: AutoDraft) => {
    setSvcs(d.services.map((s) => ({ name: s.name, description: s.description, category: s.category, durationMin: s.durationMin, price: s.priceCents == null ? "" : String(s.priceCents / 100).replace(".", ","), uncertain: s.uncertain })));
    setHoursFound(!!d.hours);
    setWeek(d.hours ?? DEFAULT_WEEK);
    if (d.description) setDesc(d.description);
    if (d.address) setAddr({ street: d.address.street, postalCode: d.address.postalCode, city: d.address.city });
    setPhone(d.phone);
    setReady(true);
  };

  const scan = () =>
    startScan(async () => {
      setError(null); setNotice(null);
      const fd = new FormData();
      files.forEach((f) => fd.append("images", f));
      fd.append("url", url);
      const r = await autoSetupScan(fd).catch(() => null);
      if (!r) return setError("La lecture a échoué. Vérifiez votre connexion et réessayez.");
      if (!r.ok) return setError(r.error);
      if (r.siteRead === false) setNotice("Le lien n'a pas pu être lu (certains sites bloquent la lecture) : les photos ont été utilisées.");
      load(r.draft);
      window.scrollTo({ top: 0 });
    });

  const setSvc = (i: number, patch: Partial<Svc>) => setSvcs((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const save = () =>
    startSave(async () => {
      setError(null);
      const items = svcs.filter((s) => s.name.trim().length >= 2).map((s) => {
        const p = s.price.trim().replace(",", ".");
        return { name: s.name.trim(), description: s.description, category: s.category, durationMin: Math.min(720, Math.max(5, Math.round(Number(s.durationMin) || 30))), priceCents: p && !Number.isNaN(Number(p)) ? Math.round(Number(p) * 100) : null };
      });
      if (items.length) {
        const r = await importServices(items);
        if (!r.ok) return setError(r.error);
        setSvcs([]); // déjà enregistrées : un second clic ne les crée pas deux fois
      }
      if (canHours) {
        const w: Record<string, { start: string; end: string }[]> = {};
        for (const d of DAYS) { const v = week[d]; if (v) w[String(d)] = [{ start: v.start, end: v.end }]; }
        const r = await saveWeeklyHours(null, w);
        if (!r.ok) return setError(`Vos prestations sont enregistrées, mais pas vos horaires : ${r.error}`);
      }
      if (canProfile) {
        const r = await saveAutoProfile({ description: desc, street: addr.street, postalCode: addr.postalCode, city: addr.city, phone });
        if (!r.ok) return setError(`Vos prestations et vos horaires sont enregistrés, mais pas votre présentation : ${r.error}`);
      }
      router.push("/app/demarrer/rdv?etape=4");
    });

  if (!ready) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link href="/app/demarrer/rdv" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden="true" />Je préfère le faire moi-même</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Nous préparons votre page pour vous</h1>
        <p className="mt-2 text-base text-muted">Envoyez-nous vos tarifs : nous créons vos prestations, vos horaires et votre présentation. Il vous suffit de relire et de corriger. Rien n&apos;est mis en ligne sans votre accord.</p>

        <div className={`${card} mt-6 space-y-6`}>
          <div>
            <p className="text-base font-semibold">1. Une photo de vos tarifs</p>
            <p className="mt-1 text-sm text-muted">Votre carte de prix, une affiche, ou une capture d&apos;écran de votre page actuelle. Jusqu&apos;à 6 images.</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { setFiles((l) => [...l, ...Array.from(e.target.files ?? [])].slice(0, 6)); e.target.value = ""; setError(null); }} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={scanning || files.length >= 6} className="mt-3 flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border-strong bg-surface-muted px-4 py-5 text-base font-medium transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">
              <ImagePlus className="size-6 text-accent" aria-hidden="true" />
              {files.length ? "Ajouter une autre photo" : "Choisir ou prendre une photo"}
            </button>
            {files.length ? (
              <ul className="mt-3 space-y-1.5">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <button type="button" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} disabled={scanning} aria-label={`Retirer ${f.name}`} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger"><Trash2 className="size-4" aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Field label="2. Vous avez un site ? Son adresse (facultatif)" htmlFor="auto-url" hint="Nous y récupérons vos horaires, votre adresse et vos prestations. Facebook et Google bloquent souvent la lecture : dans ce cas, privilégiez une capture d'écran.">
            <Input id="auto-url" type="url" inputMode="url" value={url} onChange={(e) => { setUrl(e.target.value); setError(null); }} placeholder="www.monsite.be" autoComplete="url" maxLength={500} disabled={scanning} />
          </Field>
          {error ? <p className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p> : null}
          <button type="button" onClick={scan} disabled={scanning || (!files.length && !url.trim())} className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-lg font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">
            {scanning ? <><Loader2 className="size-5 animate-spin" aria-hidden="true" />Lecture en cours, jusqu&apos;à une minute…</> : <><Sparkles className="size-5" aria-hidden="true" />Préparer ma page</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Voici ce que nous avons préparé. Relisez et corrigez si nécessaire.</h1>
      <p className="mt-2 text-base text-muted">Rien n&apos;est encore enregistré. Corrigez les erreurs, supprimez ce qui est inutile, puis validez en bas de la page.</p>
      {notice ? <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm">{notice}</p> : null}

      <section className={`${card} mt-6`} aria-labelledby="auto-svc">
        <h2 id="auto-svc" className="text-lg font-semibold">Vos prestations ({svcs.length})</h2>
        {svcs.length ? (
          <ul className="mt-4 space-y-3">
            {svcs.map((s, i) => (
              <li key={i} className="rounded-xl border border-border p-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_7rem_2.75rem]">
                  <label className="col-span-2 text-xs font-medium text-muted sm:col-span-1">Nom<Input className="mt-1" value={s.name} onChange={(e) => setSvc(i, { name: e.target.value })} maxLength={80} /></label>
                  <label className="text-xs font-medium text-muted">Durée (min)<Input className="mt-1" type="number" inputMode="numeric" min={5} max={720} step={5} value={s.durationMin} onChange={(e) => setSvc(i, { durationMin: Number(e.target.value) })} /></label>
                  <label className="text-xs font-medium text-muted">Prix (€)<Input className="mt-1" inputMode="decimal" value={s.price} onChange={(e) => setSvc(i, { price: e.target.value })} placeholder="Libre" /></label>
                  <button type="button" onClick={() => setSvcs((l) => l.filter((_, j) => j !== i))} aria-label={`Retirer ${s.name}`} className="col-span-2 flex h-11 items-center justify-center gap-1.5 self-end rounded-lg border border-border text-sm text-muted hover:border-danger hover:text-danger sm:col-span-1"><Trash2 className="size-4" aria-hidden="true" /><span className="sm:hidden">Retirer</span></button>
                </div>
                {s.category || s.uncertain ? <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">{s.category ? <span>Rubrique : {s.category}</span> : null}{s.uncertain ? <span className="inline-flex items-center gap-1 font-medium text-warning"><TriangleAlert className="size-3.5" aria-hidden="true" />À vérifier : durée ou prix peu lisible</span> : null}</p> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-muted">Aucune prestation trouvée. Vous pourrez les ajouter à l&apos;étape suivante du guide.</p>}
      </section>

      <section className={`${card} mt-4`} aria-labelledby="auto-hours">
        <h2 id="auto-hours" className="text-lg font-semibold">Vos horaires</h2>
        <p className="mt-1 text-sm text-muted">{hoursFound ? "Trouvés dans ce que vous avez envoyé. Vérifiez-les." : "Je ne les ai pas trouvés : voici une proposition, corrigez-la."}</p>
        <ul className="mt-4 space-y-2">
          {DAYS.map((d) => {
            const v = week[d];
            return (
              <li key={d} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex w-36 items-center gap-2.5 text-sm font-medium"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={!!v} disabled={!canHours} onChange={(e) => setWeek((w) => ({ ...w, [d]: e.target.checked ? { start: "09:00", end: "18:00" } : null }))} />{DAY_LABEL[d]}</label>
                {v ? (
                  <span className="flex items-center gap-2 text-sm">
                    <input type="time" aria-label={`${DAY_LABEL[d]} : début`} value={v.start} disabled={!canHours} onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...v, start: e.target.value } }))} className="h-11 rounded-lg border border-border-strong bg-surface px-2" />
                    <span className="text-muted">à</span>
                    <input type="time" aria-label={`${DAY_LABEL[d]} : fin`} value={v.end} disabled={!canHours} onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...v, end: e.target.value } }))} className="h-11 rounded-lg border border-border-strong bg-surface px-2" />
                  </span>
                ) : <span className="text-sm text-muted">Fermé</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {canProfile ? (
        <section className={`${card} mt-4 space-y-4`} aria-labelledby="auto-profile">
          <h2 id="auto-profile" className="text-lg font-semibold">Votre présentation et votre adresse</h2>
          <Field label="Présentation (deux ou trois phrases)" htmlFor="auto-desc" hint="Écrite à partir de ce que vous avez envoyé. Reformulez-la avec vos mots si vous voulez.">
            <Textarea id="auto-desc" rows={4} maxLength={1000} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Adresse" htmlFor="auto-street" className="sm:col-span-2"><Input id="auto-street" value={addr.street} onChange={(e) => setAddr((a) => ({ ...a, street: e.target.value }))} maxLength={120} autoComplete="street-address" /></Field>
            <Field label="Code postal" htmlFor="auto-zip"><Input id="auto-zip" value={addr.postalCode} onChange={(e) => setAddr((a) => ({ ...a, postalCode: e.target.value }))} maxLength={12} autoComplete="postal-code" /></Field>
            <Field label="Ville" htmlFor="auto-city"><Input id="auto-city" value={addr.city} onChange={(e) => setAddr((a) => ({ ...a, city: e.target.value }))} maxLength={80} autoComplete="address-level2" /></Field>
          </div>
        </section>
      ) : null}

      {error ? <p className="mt-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p> : null}
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="secondary" disabled={saving} onClick={() => { setReady(false); setError(null); }} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>Recommencer</Button>
        <button type="button" onClick={save} disabled={saving} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-accent px-6 text-lg font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60">
          {saving ? <><Loader2 className="size-5 animate-spin" aria-hidden="true" />Enregistrement…</> : <>Tout enregistrer et continuer<ArrowRight className="size-5" aria-hidden="true" /></>}
        </button>
      </div>
    </div>
  );
}
