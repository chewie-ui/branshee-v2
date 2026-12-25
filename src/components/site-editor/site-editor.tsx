"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, CalendarDays, ChartNoAxesColumn, ChevronRight, CircleHelp, ExternalLink, Eye, EyeOff, Images, ImagePlus, Loader2, Mail, Megaphone, Monitor, PanelTop, Plus, Scissors, ShoppingBag, Smartphone, Star, Trash2, UserRound, type LucideIcon } from "lucide-react";
import type { SocialLinks } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { cn } from "@/lib/cn";
import { SECTION_LABELS, SITE_FONTS, SITE_TEMPLATES, type SiteSection, type SiteTheme } from "@/lib/site-templates";
import { applySiteTemplate, previewSiteDraft, saveSite, setSitePublished, uploadSiteImage } from "@/server/actions/site";
import { useT } from "@/components/app-locale";

type State = { sections: SiteSection[]; theme: SiteTheme; seo: { title: string; description: string }; social: SocialLinks; logoUrl: string; customDomain: string };
type Props = { initial: State; published: boolean; publicUrl: string; visits: number; appHost: string };

const textarea = "w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30";
const TABS = [
  { key: "content", label: "Contenu" },
  { key: "templates", label: "Modèles" },
  { key: "style", label: "Style" },
  { key: "settings", label: "Réglages" },
] as const;

const SECTION_ICONS: Record<SiteSection["type"], LucideIcon> = { hero: PanelTop, services: Scissors, booking: CalendarDays, about: UserRound, gallery: Images, testimonials: Star, faq: CircleHelp, contact: Mail, stats: ChartNoAxesColumn, cta: Megaphone, shop: ShoppingBag };
const BACK = "-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted transition-colors duration-150 hover:text-text focus-visible:outline-2 focus-visible:outline-accent";

async function upload(file: File) {
  const fd = new FormData();
  fd.set("file", file);
  const r = await uploadSiteImage(fd);
  return r.ok ? (r.url ?? null) : (window.alert(r.error), null);
}

function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div className="flex items-center gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="size-16 rounded-lg border border-border object-cover" />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-lg border border-dashed border-border-strong text-muted"><ImagePlus className="size-5" aria-hidden="true" /></span>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => ref.current?.click()} icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : undefined}>{value ? t("Changer") : t("Ajouter")}</Button>
          {value ? <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")}>{t("Retirer")}</Button> : null}
        </div>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label={label} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setBusy(true); const u = await upload(f).finally(() => setBusy(false)); if (u) onChange(u); }} />
      </div>
    </div>
  );
}

/** Liste éditable d'éléments (valeurs, questions, images…). */
function ListEditor<T extends Record<string, unknown>>({ items, onChange, blank, max, render, addLabel }: { items: T[]; onChange: (v: T[]) => void; blank: T; max: number; render: (item: T, set: (p: Partial<T>) => void, i: number) => React.ReactNode; addLabel: string }) {
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="relative rounded-lg border border-border p-3 pr-11">
          {render(it, (p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x))), i)}
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger" aria-label={"Retirer cet élément"}><Trash2 className="size-4" aria-hidden="true" /></button>
        </div>
      ))}
      {items.length < max ? <Button type="button" size="sm" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => onChange([...items, { ...blank }])}>{addLabel}</Button> : null}
    </div>
  );
}

function SectionFields({ sec, set }: { sec: SiteSection; set: (data: Record<string, unknown>) => void }) {
  const t = useT();
  const d = sec.data;
  const v = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const up = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set({ ...d, [k]: e.target.value });
  const id = (k: string) => `${sec.id}-${k}`;
  const T = (k: string, label: string, max = 160) => <Field label={label} htmlFor={id(k)}><Input id={id(k)} value={v(k)} onChange={up(k)} maxLength={max} /></Field>;
  const A = (k: string, label: string, max = 400) => <Field label={label} htmlFor={id(k)}><textarea id={id(k)} value={v(k)} onChange={up(k)} maxLength={max} rows={3} className={textarea} /></Field>;
  switch (sec.type) {
    case "hero":
      return (
        <>
          {T("title", "Titre")}
          {A("subtitle", "Sous-titre")}
          {T("ctaText", t("Texte du bouton"), 60)}
          <ImageField label={t("Image de fond")} value={v("bgImage")} onChange={(u) => set({ ...d, bgImage: u })} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Alignement" htmlFor={id("align")}><Select id={id("align")} value={v("textAlign") || "center"} onChange={up("textAlign")}><option value="center">Centré</option><option value="left">{t("À gauche")}</option></Select></Field>
            {v("bgImage") ? <Field label={t("Assombrir l'image")} htmlFor={id("ov")}><input id={id("ov")} type="range" min={35} max={85} value={Number(d.overlayOpacity ?? 45)} onChange={(e) => set({ ...d, overlayOpacity: Number(e.target.value) })} className="w-full accent-[var(--accent)]" /></Field> : null}
          </div>
        </>
      );
    case "services":
      return <>{T("title", "Titre")}{T("subtitle", "Sous-titre", 300)}<p className="text-sm text-muted">{t("Vos prestations actives s'affichent automatiquement (Prestations).")}</p></>;
    case "booking":
      return (
        <>
          {T("title", "Titre")}
          {T("subtitle", "Sous-titre", 300)}
          <Field label="Affichage" htmlFor={id("mode")}><Select id={id("mode")} value={v("embedMode") || "full"} onChange={up("embedMode")}><option value="full">{t("Calendrier avec présentation")}</option><option value="compact">{t("Calendrier seul")}</option></Select></Field>
        </>
      );
    case "shop":
      return (
        <>
          {T("title", "Titre")}
          {T("subtitle", "Sous-titre", 300)}
          {T("buttonText", t("Texte du bouton"), 60)}
          <Field label={t("Produits affichés")} htmlFor={id("max")}><Select id={id("max")} value={v("max") || "6"} onChange={up("max")}>{["3", "6", "9", "12"].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <p className="text-sm text-muted">{t("Vos produits en vente sur la boutique s'affichent automatiquement, avec un bouton pour commander. La section n'apparaît que si la boutique en ligne est activée.")}</p>
        </>
      );
    case "about":
      return (
        <>
          {T("subtitle", t("Sur-titre (facultatif)"), 80)}
          {T("title", "Titre")}
          <div><p className="mb-1.5 text-sm font-medium">Texte</p><RichTextEditor initialHtml={v("text")} onChange={(html) => set({ ...d, text: html })} label={t("Texte de la section À propos")} minHeight="min-h-32" /></div>
          <ImageField label="Image" value={v("image")} onChange={(u) => set({ ...d, image: u })} />
          <p className="text-sm font-medium">{t("Points forts")}</p>
          <ListEditor items={(d.values as { title: string; desc: string }[]) ?? []} onChange={(x) => set({ ...d, values: x })} blank={{ title: "", desc: "" }} max={6} addLabel={t("Ajouter un point fort")} render={(it, s, i) => (<div className="grid gap-2"><Input value={t(it.title)} onChange={(e) => s({ title: e.target.value })} placeholder="Titre" aria-label={`Titre du point fort ${i + 1}`} maxLength={80} /><Input value={t(it.desc)} onChange={(e) => s({ desc: e.target.value })} placeholder="Description" aria-label={`Description du point fort ${i + 1}`} maxLength={240} /></div>)} />
        </>
      );
    case "gallery":
      return (
        <>
          {T("title", "Titre")}
          <Field label="Colonnes" htmlFor={id("cols")}><Select id={id("cols")} value={v("columns") || "3"} onChange={up("columns")}><option value="2">2</option><option value="3">3</option><option value="4">4</option></Select></Field>
          <ListEditor items={(d.images as { url: string; caption: string }[]) ?? []} onChange={(x) => set({ ...d, images: x })} blank={{ url: "", caption: "" }} max={24} addLabel={t("Ajouter une image")} render={(it, s, i) => (<div className="space-y-2"><ImageField label={`Image ${i + 1}`} value={it.url} onChange={(u) => s({ url: u })} /><Input value={it.caption} onChange={(e) => s({ caption: e.target.value })} placeholder={t("Légende (facultatif)")} aria-label={`Légende de l'image ${i + 1}`} maxLength={120} /></div>)} />
        </>
      );
    case "testimonials":
      return (
        <>
          {T("title", "Titre")}
          <Field label={t("Avis affichés")} htmlFor={id("src")}><Select id={id("src")} value={v("source") || "reviews"} onChange={up("source")}><option value="reviews">{t("Les avis vérifiés de votre page (recommandé)")}</option><option value="manual">{t("Des avis que je recopie moi-même")}</option></Select></Field>
          {d.source === "manual" ? (
            <>
              <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t("N'indiquez que de vrais avis de vrais clients, avec leur accord. Des avis inventés sont interdits (pratique commerciale trompeuse).")}</p>
              <ListEditor items={(d.items as { name: string; rating: number; text: string }[]) ?? []} onChange={(x) => set({ ...d, items: x })} blank={{ name: "", rating: 5, text: "" }} max={12} addLabel={t("Ajouter un avis")} render={(it, s, i) => (<div className="grid gap-2"><div className="flex gap-2"><Input value={it.name} onChange={(e) => s({ name: e.target.value })} placeholder={t("Prénom et initiale")} aria-label={`Auteur de l'avis ${i + 1}`} maxLength={80} /><Select value={String(it.rating)} onChange={(e) => s({ rating: Number(e.target.value) })} className="w-24" aria-label={`Note de l'avis ${i + 1}`}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}/5</option>)}</Select></div><textarea value={t(it.text)} onChange={(e) => s({ text: e.target.value })} rows={2} maxLength={600} className={textarea} aria-label={`Texte de l'avis ${i + 1}`} /></div>)} />
            </>
          ) : <p className="text-sm text-muted">{t("Seuls les avis laissés par vos clients après un rendez-vous apparaissent. La section est masquée tant qu'il n'y en a pas.")}</p>}
        </>
      );
    case "faq":
      return (
        <>
          {T("title", "Titre")}
          <ListEditor items={(d.items as { question: string; answer: string }[]) ?? []} onChange={(x) => set({ ...d, items: x })} blank={{ question: "", answer: "" }} max={20} addLabel={t("Ajouter une question")} render={(it, s, i) => (<div className="grid gap-2"><Input value={it.question} onChange={(e) => s({ question: e.target.value })} placeholder={t("Question")} aria-label={`Question ${i + 1}`} maxLength={240} /><textarea value={it.answer} onChange={(e) => s({ answer: e.target.value })} placeholder="Réponse" rows={2} maxLength={1500} className={textarea} aria-label={`Réponse ${i + 1}`} /></div>)} />
        </>
      );
    case "stats":
      return (
        <>
          {T("title", "Titre")}
          <p className="text-sm text-muted">{t("Uniquement des chiffres réels et vérifiables.")}</p>
          <ListEditor items={(d.items as { number: string; label: string }[]) ?? []} onChange={(x) => set({ ...d, items: x })} blank={{ number: "", label: "" }} max={6} addLabel={t("Ajouter un chiffre")} render={(it, s, i) => (<div className="flex gap-2"><Input value={it.number} onChange={(e) => s({ number: e.target.value })} placeholder={t("15 ans")} className="w-28" aria-label={`Chiffre ${i + 1}`} maxLength={20} /><Input value={t(it.label)} onChange={(e) => s({ label: e.target.value })} placeholder={t("d'expérience")} aria-label={`Libellé du chiffre ${i + 1}`} maxLength={80} /></div>)} />
        </>
      );
    case "cta":
      return <>{T("title", "Titre")}{A("text", "Texte")}{T("buttonText", t("Texte du bouton"), 60)}<Field label={t("Lien du bouton")} htmlFor={id("url")} hint="#booking pour la réservation, ou une adresse https://"><Input id={id("url")} value={v("buttonUrl")} onChange={up("buttonUrl")} maxLength={300} /></Field></>;
    case "contact":
      return (
        <>
          {T("title", "Titre")}
          {T("address", t("Adresse"), 240)}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{T("phone", t("Téléphone"), 40)}{T("email", "Email", 160)}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.showForm !== false} onChange={(e) => set({ ...d, showForm: e.target.checked })} className="size-4 accent-[var(--accent)]" />{t("Formulaire de contact (les messages arrivent dans votre boîte e-mail)")}</label>
        </>
      );
    default:
      return null;
  }
}

export function SiteEditor({ initial, published: initialPublished, publicUrl, visits, appHost }: Props) {
  const t = useT();
  const [st, setSt] = useState<State>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("content");
  const [open, setOpen] = useState<string | null>(null);
  const [pane, setPane] = useState<"edit" | "view">("edit");
  const [phone, setPhone] = useState(false);
  const [published, setPublished] = useState(initialPublished);
  // Aperçu en direct : chaque changement s'affiche (brouillon non enregistré) ; une 2e iframe se charge
  // en arrière-plan puis remplace la première, à la même position de défilement (pas de flash blanc).
  const [frames, setFrames] = useState<{ n: number; src: string; shown: boolean }[]>([{ n: 0, src: "/apercu-site", shown: true }]);
  const frameEls = useRef(new Map<number, HTMLIFrameElement>());
  const refresh = (draft: boolean) => setFrames((f) => [...f.filter((x) => x.shown), { n: Date.now(), src: `/apercu-site${draft ? "?brouillon=1&" : "?"}v=${Date.now()}`, shown: false }]);
  const swapIn = (n: number) => {
    const cur = frames.find((x) => x.shown);
    try {
      const y = cur ? frameEls.current.get(cur.n)?.contentWindow?.scrollY ?? 0 : 0;
      frameEls.current.get(n)?.contentWindow?.scrollTo(0, y);
    } catch { /* même origine : ne devrait pas arriver */ }
    setFrames((f) => f.filter((x) => x.n === n).map((x) => ({ ...x, shown: true })));
  };
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(st) !== saved;
  const patch = (p: Partial<State>) => setSt((s) => ({ ...s, ...p }));
  const setSections = (f: (l: SiteSection[]) => SiteSection[]) => setSt((s) => ({ ...s, sections: f(s.sections) }));
  const move = (i: number, dir: -1 | 1) => setSections((l) => { const c = [...l]; const j = i + dir; if (j < 0 || j >= c.length) return c; [c[i], c[j]] = [c[j]!, c[i]!]; return c; });

  // Changement non enregistré : aperçu mis à jour ~0,6 s après la dernière modification.
  const draftJson = JSON.stringify(st);
  const wasDirty = useRef(false);
  useEffect(() => {
    if (!dirty) {
      if (wasDirty.current) refresh(false); // « Annuler » : retour au site enregistré
      wasDirty.current = false;
      return;
    }
    wasDirty.current = true;
    const id = setTimeout(async () => {
      const r = await previewSiteDraft({ ...st, theme: { ...st.theme, headingFont: (st.theme.headingFont ?? "") as SiteTheme["fontFamily"] } } as never);
      if (r.ok) refresh(true);
    }, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftJson, dirty]);

  const run = (f: () => Promise<{ ok: boolean; text: string }>) => start(async () => setMsg(await f()));
  const store = async () => {
    const r = await saveSite({ ...st, theme: { ...st.theme, headingFont: (st.theme.headingFont ?? "") as SiteTheme["fontFamily"] } } as never);
    if (r.ok) { setSaved(JSON.stringify(st)); refresh(false); }
    return { ok: r.ok, text: r.ok ? (r.message ?? t("Enregistré.")) : (r.error ?? t("Erreur.")) };
  };
  const setOnline = async (on: boolean) => {
    const r = await setSitePublished(on);
    if (r.ok) setPublished(on);
    return { ok: r.ok, text: r.ok ? (r.message ?? "") : (r.error ?? t("Erreur.")) };
  };
  // Publier enregistre d'abord ce qui ne l'est pas : un seul bouton, jamais de site en ligne à moitié à jour.
  const publish = () => run(async () => { if (dirty) { const s = await store(); if (!s.ok) return s; } return setOnline(true); });

  const index = st.sections.findIndex((x) => x.id === open);
  const current = index >= 0 ? st.sections[index]! : null;
  const show = (id: string | null) => {
    setOpen(id);
    const el = id ? [...frameEls.current.values()].at(-1)?.contentDocument : null;
    const target = el?.getElementById(id === st.sections.find((x) => x.type === "booking")?.id ? "booking" : id!);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // Un clic dans l'aperçu ouvre la partie du site à modifier (les liens de l'aperçu ne partent pas ailleurs).
  const pick = (el: HTMLIFrameElement) => {
    const doc = el.contentDocument;
    if (!doc) return;
    doc.addEventListener("click", (e) => {
      const from = e.target as Element | null;
      e.preventDefault();
      const id = from?.closest?.("section[id]")?.id;
      if (!id) return;
      setTab("content"); setAdding(false); setPane("edit");
      setOpen(id === "booking" ? (st.sections.find((x) => x.type === "booking")?.id ?? null) : id);
    }, true);
  };
  const seg = (on: boolean) => cn("inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent", on ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text");
  const actions = (
    <>
      {dirty ? <Button variant="ghost" disabled={pending} onClick={() => { setSt(JSON.parse(saved)); setMsg(null); }}>{t("Annuler")}</Button> : null}
      {dirty ? <Button variant={published ? "primary" : "secondary"} loading={pending} onClick={() => run(store)}>{published ? t("Mettre à jour le site") : t("Enregistrer")}</Button> : null}
      {published && !dirty ? <a href={publicUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{t("Voir le site")}<ExternalLink className="size-4" aria-hidden="true" /></a> : null}
      {published ? null : <Button disabled={pending} onClick={publish}>{t("Publier")}</Button>}
    </>
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("Mon site")}</h1>
        <span className={cn("inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium", published ? "bg-success-soft text-success" : "bg-surface-muted text-muted")}>
          <span className={cn("size-2 rounded-full", published ? "bg-success" : "bg-border-strong")} aria-hidden="true" />
          {published ? t("En ligne") : t("Pas encore en ligne")}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:ml-0 max-sm:w-full max-sm:[&>*]:grow">{actions}</div>
      </div>
      {msg ? <p className={cn("mb-4 rounded-xl px-4 py-3 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role="status">{t(msg.text)}</p> : null}

      {/* Petit écran : on modifie ou on regarde, un seul des deux à la fois. */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1 xl:hidden">
        <button type="button" aria-pressed={pane === "edit"} onClick={() => setPane("edit")} className={seg(pane === "edit")}>{t("Modifier")}</button>
        <button type="button" aria-pressed={pane === "view"} onClick={() => setPane("view")} className={seg(pane === "view")}>{t("Aperçu")}</button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[24rem_minmax(0,1fr)]">
        <div className={cn("min-w-0 self-start rounded-xl border border-border bg-surface", pane === "view" && "max-xl:hidden")}>
          <div className="p-3 pb-0">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface-muted p-1" role="tablist" aria-label={t("Éditeur du site")}>
              {TABS.map((tb) => (
                <button key={tb.key} type="button" role="tab" aria-selected={tab === tb.key} onClick={() => { setTab(tb.key); setAdding(false); }} className={cn(seg(tab === tb.key), "px-1")}>{t(tb.label)}</button>
              ))}
            </div>
          </div>
          <div className="space-y-4 p-4 xl:max-h-[calc(100dvh-230px)] xl:overflow-y-auto">
            {tab === "content" && adding ? (
              <>
                <button type="button" onClick={() => setAdding(false)} className={BACK}><ArrowLeft className="size-4" aria-hidden="true" />{t("Retour")}</button>
                <p className="text-lg font-semibold">{t("Que voulez-vous ajouter ?")}</p>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(SECTION_LABELS) as SiteSection["type"][]).filter((ty) => (ty !== "booking" && ty !== "shop") || !st.sections.some((x) => x.type === ty)).map((ty) => {
                    const Icon = SECTION_ICONS[ty];
                    return (
                      <button key={ty} type="button" className="flex min-h-24 flex-col items-start justify-between gap-2 rounded-xl bg-surface-muted p-3 text-left text-sm font-medium transition-colors duration-150 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent" onClick={() => { const id = `${ty}-${Date.now().toString(36)}`; setSections((l) => [...l, { id, type: ty, enabled: true, data: { title: t(SECTION_LABELS[ty]) } }]); setOpen(id); setAdding(false); }}>
                        <Icon className="size-5 text-accent" aria-hidden="true" />{t(SECTION_LABELS[ty])}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : tab === "content" && current ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setOpen(null)} className={BACK}><ArrowLeft className="size-4" aria-hidden="true" />{t("Toutes les parties")}</button>
                  <button type="button" role="switch" aria-checked={current.enabled} onClick={() => setSections((l) => l.map((x) => (x.id === current.id ? { ...x, enabled: !x.enabled } : x)))} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
                    {current.enabled ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}{current.enabled ? t("Affichée") : t("Masquée")}
                  </button>
                </div>
                <p className="text-lg font-semibold">{t(SECTION_LABELS[current.type])}</p>
                <SectionFields key={current.id} sec={current} set={(data) => setSections((l) => l.map((x) => (x.id === current.id ? { ...x, data } : x)))} />
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  <Button type="button" size="sm" variant="secondary" disabled={index === 0} icon={<ArrowUp className="size-4" aria-hidden="true" />} onClick={() => move(index, -1)}>{t("Monter")}</Button>
                  <Button type="button" size="sm" variant="secondary" disabled={index === st.sections.length - 1} icon={<ArrowDown className="size-4" aria-hidden="true" />} onClick={() => move(index, 1)}>{t("Descendre")}</Button>
                  <Button type="button" size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => { setSections((l) => l.filter((x) => x.id !== current.id)); setOpen(null); }}>{t("Supprimer")}</Button>
                </div>
              </>
            ) : tab === "content" ? (
              <>
                <ul className="-mx-1">
                  {st.sections.map((sec) => {
                    const Icon = SECTION_ICONS[sec.type];
                    return (
                      <li key={sec.id}>
                        <button type="button" onClick={() => show(sec.id)} className="flex min-h-13 w-full items-center gap-3 rounded-xl px-3 text-left font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
                          <Icon className={cn("size-5 shrink-0", sec.enabled ? "text-accent" : "text-muted")} aria-hidden="true" />
                          <span className={cn("min-w-0 flex-1 truncate", !sec.enabled && "text-muted")}>{t(SECTION_LABELS[sec.type])}</span>
                          {sec.enabled ? null : <span className="text-sm font-normal text-muted">{t("Masquée")}</span>}
                          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <Button variant="secondary" className="w-full" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setAdding(true)} disabled={st.sections.length >= 20}>{t("Ajouter une partie")}</Button>
              </>
            ) : null}

            {tab === "templates" ? (
              <>
                <p className="text-sm text-muted">{t("Un modèle remplace les textes, les sections et l'apparence. Votre logo, vos réseaux, vos coordonnées et votre domaine sont gardés.")}</p>
                {SITE_TEMPLATES.map((tp) => (
                  <div key={tp.id} className="overflow-hidden rounded-lg border border-border">
                    <div className="flex h-20 items-end gap-2 p-3" style={{ background: tp.thumb.bg, color: tp.thumb.text }}>
                      <span className="text-lg font-semibold" style={{ fontFamily: tp.theme.headingFont || tp.theme.fontFamily }}>{tp.name}</span>
                      <span className="mb-1 h-3 w-10 rounded-full" style={{ background: tp.thumb.accent }} aria-hidden="true" />
                    </div>
                    <div className="space-y-2 p-3">
                      <p className="text-sm font-medium">{tp.tagline}</p>
                      <p className="text-sm text-muted">{t(tp.description)}</p>
                      <Button size="sm" variant="secondary" disabled={pending} onClick={() => { if (!window.confirm(`Appliquer le modèle « ${tp.name} » ? Vos sections actuelles seront remplacées.`)) return; start(async () => { const r = await applySiteTemplate(tp.id); setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "") : (r.error ?? t("Erreur.")) }); if (r.ok) window.location.reload(); }); }}>{t("Appliquer ce modèle")}</Button>
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {tab === "style" ? (
              <>
                {([["primaryColor", t("Couleur principale")], ["bgColor", "Fond"], ["textColor", "Texte"]] as const).map(([k, label]) => (
                  <div key={k} className="flex items-center justify-between gap-3">
                    <label htmlFor={`c-${k}`} className="text-sm font-medium">{label}</label>
                    <span className="flex items-center gap-2">
                      <input id={`c-${k}`} type="color" value={st.theme[k]} onChange={(e) => patch({ theme: { ...st.theme, [k]: e.target.value } })} className="size-9 cursor-pointer rounded-md border border-border-strong bg-surface p-0.5" />
                      <code className="w-20 text-xs text-muted">{st.theme[k]}</code>
                    </span>
                  </div>
                ))}
                <Field label={t("Police du texte")} htmlFor="f-body"><Select id="f-body" value={st.theme.fontFamily} onChange={(e) => patch({ theme: { ...st.theme, fontFamily: e.target.value } })}>{SITE_FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
                <Field label={t("Police des titres")} htmlFor="f-head"><Select id="f-head" value={st.theme.headingFont ?? ""} onChange={(e) => patch({ theme: { ...st.theme, headingFont: e.target.value } })}><option value="">{t("Identique au texte")}</option>{SITE_FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
                <Field label="Coins" htmlFor="f-round"><Select id="f-round" value={st.theme.roundness} onChange={(e) => patch({ theme: { ...st.theme, roundness: e.target.value as SiteTheme["roundness"] } })}><option value="sharp">Droits</option><option value="soft">Arrondis</option><option value="round">{t("Très arrondis")}</option></Select></Field>
                <ImageField label="Logo" value={st.logoUrl} onChange={(u) => patch({ logoUrl: u })} />
                <p className="text-xs text-muted">{t("Le texte des boutons passe automatiquement en noir ou en blanc pour rester lisible.")}</p>
              </>
            ) : null}

            {tab === "settings" ? (
              <>
                <p className="text-sm font-semibold">{t("Référencement (Google)")}</p>
                <Field label={`Titre (${st.seo.title.length}/70)`} htmlFor="seo-t"><Input id="seo-t" value={st.seo.title} onChange={(e) => patch({ seo: { ...st.seo, title: e.target.value } })} maxLength={70} /></Field>
                <Field label={`Description (${st.seo.description.length}/170)`} htmlFor="seo-d"><textarea id="seo-d" value={st.seo.description} onChange={(e) => patch({ seo: { ...st.seo, description: e.target.value } })} maxLength={170} rows={3} className={textarea} /></Field>
                <p className="pt-2 text-sm font-semibold">{t("Réseaux sociaux")}</p>
                {(["instagram", "facebook", "tiktok", "linkedin", "youtube", "whatsapp"] as const).map((k) => (
                  <Field key={k} label={k === "whatsapp" ? t("WhatsApp (numéro)") : k[0]!.toUpperCase() + k.slice(1)} htmlFor={`so-${k}`}><Input id={`so-${k}`} value={st.social[k] ?? ""} onChange={(e) => patch({ social: { ...st.social, [k]: e.target.value } })} placeholder={k === "whatsapp" ? "+32 470 12 34 56" : "https://…"} maxLength={200} /></Field>
                ))}
                <p className="pt-2 text-sm font-semibold">{t("Nom de domaine")}</p>
                <Field label={t("Votre domaine (facultatif)")} htmlFor="dom" hint={`Chez votre registraire, créez un enregistrement CNAME de ce domaine vers ${appHost}. La mise en service (certificat HTTPS) est faite par l'équipe : écrivez-nous depuis Aide et support.`}>
                  <Input id="dom" value={st.customDomain} onChange={(e) => patch({ customDomain: e.target.value.trim().toLowerCase() })} placeholder="www.moncabinet.be" maxLength={120} />
                </Field>
                {published ? (
                  <div className="border-t border-border pt-4">
                    <p className="mb-3 text-sm text-muted">{t(visits > 1 ? "{n} visites depuis la mise en ligne." : "{n} visite depuis la mise en ligne.", { n: visits })}</p>
                    <Button variant="secondary" disabled={pending} onClick={() => run(() => setOnline(false))}>{t("Retirer le site")}</Button>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <div className={cn("min-w-0 overflow-hidden rounded-xl border border-border bg-surface", pane === "edit" && "max-xl:hidden")}>
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-muted">
            <span className="px-1 max-sm:hidden">{t("Cliquez sur une partie du site pour la modifier.")}</span>
            <span className="ml-auto flex items-center gap-1">
              <span className="hidden gap-1 rounded-xl bg-surface-muted p-1 md:flex">
                <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)} aria-label={t("Voir comme sur un ordinateur")} title={t("Ordinateur")} className={cn(seg(!phone), "min-h-9")}><Monitor className="size-4" aria-hidden="true" /></button>
                <button type="button" aria-pressed={phone} onClick={() => setPhone(true)} aria-label={t("Voir comme sur un téléphone")} title={t("Téléphone")} className={cn(seg(phone), "min-h-9")}><Smartphone className="size-4" aria-hidden="true" /></button>
              </span>
              <a href="/apercu-site" target="_blank" rel="noreferrer" className="flex size-11 items-center justify-center rounded-lg hover:bg-surface-muted" aria-label={t("Ouvrir l'aperçu dans un onglet")}><ExternalLink className="size-4" aria-hidden="true" /></a>
            </span>
          </div>
          <div className={cn("relative h-[calc(100dvh-230px)] min-h-[520px]", phone && "bg-surface-muted")}>
            {frames.map((f) => (
              <iframe
                key={f.n}
                ref={(el) => { if (el) frameEls.current.set(f.n, el); else frameEls.current.delete(f.n); }}
                src={f.src}
                title={t("Aperçu du site")}
                onLoad={(e) => { pick(e.currentTarget); if (!f.shown) swapIn(f.n); }}
                aria-hidden={f.shown ? undefined : true}
                tabIndex={f.shown ? undefined : -1}
                className={cn("absolute inset-0 mx-auto h-full bg-white", phone ? "w-full max-w-[390px]" : "w-full", !f.shown && "pointer-events-none opacity-0")}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
