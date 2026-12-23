"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImagePlus, Loader2, Plus, Trash2, Video, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { fileUrl, readVideo, useUpload } from "@/components/training/use-upload";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Steps } from "@/components/ui/steps";
import { cn } from "@/lib/cn";
import { shrink } from "@/lib/shrink-image";
import { MAX_VIDEO, UNITS, parseQty } from "@/lib/training";
import { deleteGuide, saveGuide, type GuideInput } from "@/server/actions/training";

type Row = { key: number; name: string; qty: string; unit: string };
type Line = { key: number; text: string; photo: string | null; busy?: boolean };
export type GuideDraft = Omit<GuideInput, "again">;
const comma = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
const ICON = "flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30";
const BIG = "h-12 text-base";

/** Une fiche en trois écrans : la vidéo, les quantités, les étapes. Rien n'est obligatoire à part le nom. */
export function GuideEditor({ initial, categories, learnedBy = 0 }: { initial: GuideDraft; categories: string[]; learnedBy?: number }) {
  const t = useT(), router = useRouter();
  const { send, cancel } = useUpload();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(initial.id ? 2 : 0);
  const [v, setV] = useState({ title: initial.title, category: initial.category, summary: initial.summary, tips: initial.tips, yieldQty: comma(initial.yieldQty), yieldUnit: initial.yieldUnit || "pièce" });
  const nextKey = useRef(1000);
  const [items, setItems] = useState<Row[]>(initial.items.length ? initial.items.map((i, k) => ({ key: k, name: i.name, qty: comma(i.qty), unit: i.unit })) : [{ key: 0, name: "", qty: "", unit: "g" }]);
  const [lines, setLines] = useState<Line[]>(initial.steps.length ? initial.steps.map((s, k) => ({ key: k, text: s.text, photo: s.photo })) : [{ key: 0, text: "", photo: null }]);
  const [video, setVideo] = useState({ id: initial.videoId, poster: initial.posterId, seconds: initial.videoSeconds });
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [asking, setAsking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const focusLast = useRef<string | null>(null);

  useEffect(() => { if (first.current) { first.current = false; return; } window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => { if (focusLast.current) { document.querySelector<HTMLElement>(focusLast.current)?.focus(); focusLast.current = null; } });
  // Fermer l'onglet pendant l'écriture ou l'envoi : le navigateur demande confirmation.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = () => { setDirty(true); setError(null); };
  const set = (p: Partial<typeof v>) => { touch(); setV((o) => ({ ...o, ...p })); };
  const row = (key: number, p: Partial<Row>) => { touch(); setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x))); };
  const line = (key: number, p: Partial<Line>) => { touch(); setLines((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x))); };
  const addRow = () => { const key = nextKey.current++; touch(); setItems((l) => [...l, { key, name: "", qty: "", unit: l.at(-1)?.unit ?? "g" }]); focusLast.current = `#it-${key}`; };
  const addLine = () => { const key = nextKey.current++; touch(); setLines((l) => [...l, { key, text: "", photo: null }]); focusLast.current = `#st-${key}`; };
  const moveLine = (i: number, d: number) => { touch(); setLines((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d]!, n[i]!]; return n; }); };

  const pickVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    touch(); setNote(null);
    if (f.size > MAX_VIDEO) return setError(t("Vidéo trop lourde (300 Mo maximum). Filmez en 1080p, ou coupez-la en deux fiches."));
    setProgress(0);
    const info = await readVideo(f);
    const r = await send(f, "video", setProgress);
    if (!r.ok) { setProgress(null); if (r.error) setError(t(r.error)); return; }
    const p = info.poster ? await send(info.poster, "photo", () => {}) : null;
    setVideo({ id: r.id, poster: p?.ok ? p.id : null, seconds: info.seconds });
    setProgress(null);
    if (r.hevc) setNote(t("Cette vidéo est au format « haute efficacité » : certains téléphones Android ne la liront pas. Sur iPhone, choisissez Réglages › Appareil photo › Formats › Le plus compatible, puis filmez à nouveau."));
  };
  const pickPhoto = async (key: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    line(key, { busy: true });
    const r = await send(await shrink(f, 1600, 0.85), "photo", () => {});
    line(key, r.ok ? { busy: false, photo: r.id } : { busy: false });
    if (!r.ok && r.error) setError(t(r.error));
  };

  const problem = (s: number): string | null => {
    if (s === 0 && !v.title.trim()) return t("Donnez un nom à la fiche.");
    if (s === 1) {
      const filled = items.filter((i) => i.name.trim() || i.qty.trim());
      const noName = filled.find((i) => !i.name.trim());
      if (noName) return t("Il manque le nom d'un ingrédient ou d'un produit.");
      const bad = filled.find((i) => i.qty.trim() && parseQty(i.qty) === null);
      if (bad) return t("« {x} » : la quantité n'est pas un nombre.", { x: bad.name });
      if (v.yieldQty.trim() && !parseQty(v.yieldQty)) return t("Indiquez pour combien sont ces quantités (ex. 8).");
    }
    return null;
  };
  const go = (i: number) => {
    for (let s = 0; s < i; s++) { const p = problem(s); if (p) { setStep(s); return setError(p); } }
    setError(null); setStep(i); setReached((r) => Math.max(r, i));
  };
  const save = (published: boolean) => {
    for (const s of [0, 1]) { const p = problem(s); if (p) { setStep(s); return setError(p); } }
    if (progress !== null || lines.some((l) => l.busy)) return setError(t("Un envoi est en cours. Patientez un instant."));
    start(async () => {
      const list = items.filter((i) => i.name.trim());
      const r = await saveGuide({
        id: initial.id, title: v.title, category: v.category, summary: v.summary, tips: v.tips, published, again: again && published,
        yieldQty: list.length ? parseQty(v.yieldQty) || null : null, yieldUnit: v.yieldUnit,
        items: list.map((i) => ({ name: i.name, qty: i.qty.trim() ? parseQty(i.qty) : null, unit: i.unit as GuideInput["items"][number]["unit"] })),
        steps: lines.map((l) => ({ text: l.text, photo: l.photo })), videoId: video.id, posterId: video.poster, videoSeconds: video.seconds,
      }).catch(() => ({ ok: false as const, error: "Enregistrement impossible. Vérifiez votre connexion et réessayez." }));
      if (!r.ok) return setError(t(r.error));
      setDirty(false);
      router.push(`/app/formation/${r.id}`);
      router.refresh();
    });
  };

  const back = initial.id ? `/app/formation/${initial.id}` : "/app/formation";
  const busy = progress !== null;
  return (
    <>
      <div data-focus-flow className="mb-6 flex items-center gap-3">
        <Link href={back} aria-label={t("Quitter")} title={t("Quitter")} className={cn(ICON, "-ml-2")}><X className="size-6" aria-hidden="true" /></Link>
        <h1 className="min-w-0 flex-1 text-lg font-semibold break-words">{initial.id ? t("Modifier la fiche") : t("Nouvelle fiche")}</h1>
        {initial.id ? <button type="button" className={cn(ICON, "hover:text-danger")} aria-label={t("Supprimer la fiche")} title={t("Supprimer la fiche")} onClick={() => setAsking(true)}><Trash2 className="size-5" aria-hidden="true" /></button> : null}
      </div>
      <div className="mx-auto max-w-2xl max-sm:pb-28">
        <div className="mb-8"><Steps labels={[t("Vidéo"), t("Quantités"), t("Étapes")]} current={step} reached={reached} onGo={go} label={t("Étapes")} /></div>
        <h2 ref={title} tabIndex={-1} className="mb-5 text-2xl font-bold tracking-tight outline-none!">{[t("Montrez le geste"), t("Combien de chaque ?"), t("Comment on fait ?")][step]}</h2>

        {step === 0 ? (
          <div className="space-y-6">
            <Field label={t("Nom de la fiche")} htmlFor="g-title"><Input id="g-title" value={v.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder={t("Ex. Maki saumon avocat")} className={BIG} autoFocus={!initial.id} /></Field>
            <div>
              {video.id && !busy ? (
                <div className="space-y-3">
                  <video key={video.id} src={fileUrl(video.id)} poster={video.poster ? fileUrl(video.poster) : undefined} controls playsInline preload="metadata" className="aspect-video w-full rounded-2xl bg-black object-contain" />
                  <div className="flex flex-wrap gap-2">
                    <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium transition-colors focus-within:outline-2 focus-within:outline-accent hover:bg-surface-muted"><Video className="size-4" aria-hidden="true" />{t("Changer la vidéo")}<input type="file" accept="video/*" className="sr-only" onChange={pickVideo} /></label>
                    <Button type="button" variant="ghost" className="h-11 text-danger" onClick={() => { touch(); setNote(null); setVideo({ id: null, poster: null, seconds: null }); }}>{t("Retirer")}</Button>
                  </div>
                </div>
              ) : (
                <label className={cn("flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border-strong p-6 text-center transition-colors focus-within:border-accent", !busy && "cursor-pointer hover:border-accent hover:bg-accent-soft")}>
                  {busy ? <Loader2 className="size-9 animate-spin text-accent" aria-hidden="true" /> : <Video className="size-9 text-accent" strokeWidth={1.75} aria-hidden="true" />}
                  <span className="text-lg font-semibold">{busy ? t("Envoi de la vidéo : {n} %", { n: Math.round(progress! * 100) }) : t("Filmer ou choisir une vidéo")}</span>
                  {busy ? <span className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={Math.round(progress! * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("Envoi de la vidéo")}><span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress! * 100}%` }} /></span> : <span className="text-sm text-muted">{t("Une à trois minutes suffisent. 300 Mo maximum.")}</span>}
                  <input type="file" accept="video/*" className="sr-only" disabled={busy} onChange={pickVideo} />
                </label>
              )}
              {busy ? <p className="mt-2 flex flex-wrap items-center justify-center gap-x-1 text-sm text-muted">{t("Vous pouvez continuer la fiche pendant l'envoi.")}<button type="button" onClick={cancel} className="min-h-11 px-2 font-medium text-danger hover:underline">{t("Annuler l'envoi")}</button></p> : null}
              {note ? <p role="status" className="mt-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">{note}</p> : null}
            </div>
            <Field label={t("Catégorie (facultatif)")} htmlFor="g-cat">
              <Input id="g-cat" list="g-cats" value={v.category} maxLength={40} onChange={(e) => set({ category: e.target.value })} placeholder={t("Ex. Makis, Ouverture, Nettoyage")} className={BIG} autoComplete="off" />
              <datalist id="g-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-6">
            <p className="-mt-3 text-muted">{t("Pas de quantités pour cette fiche ? Passez à la suite.")}</p>
            <div>
              <p className="mb-1.5 text-sm font-medium">{t("Ces quantités sont pour")}</p>
              <div className="flex gap-2">
                <Input value={v.yieldQty} inputMode="decimal" onChange={(e) => set({ yieldQty: e.target.value })} placeholder="8" aria-label={t("Nombre")} className={cn(BIG, "w-24 text-center tabular-nums")} />
                <Input value={v.yieldUnit} maxLength={30} onChange={(e) => set({ yieldUnit: e.target.value })} aria-label={t("Quoi (pièce, portion, plateau…)")} className={cn(BIG, "min-w-0 flex-1")} />
              </div>
              <p className="mt-1.5 text-sm text-muted">{t("L'équipe change ce nombre, et tout se recalcule.")}</p>
            </div>
            <ul className="space-y-3">
              {items.map((i, k) => (
                <li key={i.key} className="flex flex-wrap items-center gap-2 max-sm:rounded-2xl max-sm:bg-surface-muted max-sm:p-3">
                  <Input id={`it-${i.key}`} value={i.name} maxLength={120} onChange={(e) => row(i.key, { name: e.target.value })} placeholder={k === 0 ? t("Ex. Riz vinaigré") : t("Produit")} aria-label={t("Produit {n}", { n: k + 1 })} className={cn(BIG, "min-w-0 flex-1 max-sm:basis-full")} />
                  <Input value={i.qty} inputMode="decimal" onChange={(e) => row(i.key, { qty: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && k === items.length - 1) { e.preventDefault(); addRow(); } }} placeholder="80" aria-label={t("Quantité {n}", { n: k + 1 })} className={cn(BIG, "w-24 text-center tabular-nums")} />
                  <div className="w-36 max-sm:flex-1"><Select value={i.unit} onChange={(e) => row(i.key, { unit: e.target.value })} aria-label={t("Unité {n}", { n: k + 1 })} className={BIG}>{UNITS.map((u) => <option key={u} value={u}>{t(u)}</option>)}<option value="">{t("sans unité")}</option></Select></div>
                  <button type="button" className={ICON} aria-label={t("Retirer la ligne {n}", { n: k + 1 })} disabled={items.length === 1} onClick={() => { touch(); setItems((l) => l.filter((x) => x.key !== i.key)); }}><Trash2 className="size-5" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
            <Button type="button" variant="secondary" className="h-11" icon={<Plus className="size-4" aria-hidden="true" />} onClick={addRow}>{t("Ajouter une ligne")}</Button>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-6">
            <ol className="space-y-4">
              {lines.map((l, i) => (
                <li key={l.key} className="rounded-2xl border border-border bg-surface p-4">
                  <div className="mb-2 flex items-center gap-1">
                    <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{i + 1}</span>
                    <span className="flex-1" />
                    {lines.length > 1 ? <>
                      <button type="button" className={ICON} disabled={i === 0} aria-label={t("Monter l'étape {n}", { n: i + 1 })} onClick={() => moveLine(i, -1)}><ArrowUp className="size-5" aria-hidden="true" /></button>
                      <button type="button" className={ICON} disabled={i === lines.length - 1} aria-label={t("Descendre l'étape {n}", { n: i + 1 })} onClick={() => moveLine(i, 1)}><ArrowDown className="size-5" aria-hidden="true" /></button>
                      <button type="button" className={ICON} aria-label={t("Retirer l'étape {n}", { n: i + 1 })} onClick={() => { touch(); setLines((x) => x.filter((y) => y.key !== l.key)); }}><Trash2 className="size-5" aria-hidden="true" /></button>
                    </> : null}
                  </div>
                  <Textarea id={`st-${l.key}`} value={l.text} maxLength={1500} rows={2} onChange={(e) => line(l.key, { text: e.target.value })} placeholder={i === 0 ? t("Ex. Étalez 80 g de riz sur la feuille de nori, sans appuyer.") : t("Et ensuite ?")} aria-label={t("Étape {n}", { n: i + 1 })} className="min-h-20 text-base" />
                  {l.photo ? (
                    <div className="mt-3 flex items-end gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={fileUrl(l.photo)} alt={t("Photo de l'étape {n}", { n: i + 1 })} className="h-28 max-w-[70%] rounded-xl object-cover" />
                      <Button type="button" variant="ghost" className="h-11 text-danger" onClick={() => line(l.key, { photo: null })}>{t("Retirer")}</Button>
                    </div>
                  ) : (
                    <label className="mt-2 inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium text-accent transition-colors focus-within:outline-2 focus-within:outline-accent hover:bg-surface-muted">
                      {l.busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-4" aria-hidden="true" />}{l.busy ? t("Envoi de la photo…") : t("Ajouter une photo")}
                      <input type="file" accept="image/*" className="sr-only" disabled={l.busy} onChange={(e) => pickPhoto(l.key, e)} />
                    </label>
                  )}
                </li>
              ))}
            </ol>
            <Button type="button" variant="secondary" className="h-11" icon={<Plus className="size-4" aria-hidden="true" />} onClick={addLine}>{t("Ajouter une étape")}</Button>
            <Field label={t("À ne pas rater (facultatif)")} htmlFor="g-tips"><Textarea id="g-tips" value={v.tips} maxLength={1500} rows={2} onChange={(e) => set({ tips: e.target.value })} placeholder={t("Ex. Gants obligatoires. Le saumon reste au froid jusqu'au dernier moment.")} className="min-h-20 text-base" /></Field>
            {initial.published && learnedBy ? (
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-muted p-4">
                <input type="checkbox" checked={again} onChange={(e) => { touch(); setAgain(e.target.checked); }} className="mt-0.5 size-5 accent-[var(--accent)]" />
                <span><span className="font-medium">{t("L'équipe doit la revoir")}</span><span className="block text-sm text-muted">{t(learnedBy > 1 ? "{n} personnes l'ont déjà apprise. Elle revient dans leurs fiches à apprendre." : "1 personne l'a déjà apprise. Elle revient dans ses fiches à apprendre.", { n: learnedBy })}</span></span>
              </label>
            ) : null}
          </div>
        ) : null}

        {busy && step > 0 ? <p className="mt-6 flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Envoi de la vidéo : {n} %", { n: Math.round(progress! * 100) })}</p> : null}
        {error ? <p role="alert" className="mt-6 rounded-xl bg-danger-soft px-4 py-3 text-danger">{error}</p> : null}
        <div className="mt-8 flex flex-wrap items-center gap-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:mt-0 max-sm:flex-nowrap max-sm:border-t max-sm:border-border max-sm:bg-surface max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {step > 0 ? <Button type="button" variant="ghost" className="h-12 max-sm:w-12 max-sm:shrink-0 max-sm:px-0" aria-label={t("Retour")} icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => go(step - 1)}><span className="max-sm:hidden">{t("Retour")}</span></Button> : null}
          <span className="flex-1 max-sm:hidden" />
          {step < 2 ? <Button type="button" className="h-12 px-6 text-base max-sm:flex-1" onClick={() => go(step + 1)}>{t("Continuer")}<ArrowRight className="size-5" aria-hidden="true" /></Button> : (
            <>
              <Button type="button" variant="secondary" className="h-12 text-base max-sm:flex-1 max-sm:px-3" disabled={pending} onClick={() => save(false)}>{t("Brouillon")}</Button>
              <Button type="button" className="h-12 px-6 text-base max-sm:flex-1" loading={pending} onClick={() => save(true)}>{initial.published ? t("Enregistrer") : t("Publier")}</Button>
            </>
          )}
        </div>
      </div>
      <ConfirmDialog open={asking} danger title={t("Supprimer cette fiche ?")} confirmLabel={t("Supprimer")} loading={pending} onCancel={() => setAsking(false)} onConfirm={() => start(async () => { const r = await deleteGuide(initial.id!); if (!r.ok) { setAsking(false); return setError(t(r.error)); } setDirty(false); router.push("/app/formation"); router.refresh(); })}>
        {t("La vidéo, les photos et le suivi de l'équipe sont effacés pour de bon.")}
      </ConfirmDialog>
    </>
  );
}
