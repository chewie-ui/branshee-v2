"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Check, ChevronDown, ExternalLink, Monitor, Redo2, RotateCcw, Smartphone, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { DEFAULT_THEME, FONTS, PRESETS, fontStylesheet, mix, readable, themeVars, type FullTheme } from "@/lib/booking-theme";
import { cn } from "@/lib/cn";
import { saveTheme, uploadPageBackground } from "@/server/actions/booking-page";
import { useT } from "@/components/app-locale";

type ColorKey = "accentColor" | "accentText" | "pageBg" | "calBg" | "textColor" | "dayBg" | "daySelectedBg" | "daySelectedText" | "dayHoverBg" | "btnHoverBg" | "dayAvailableColor" | "dayBusyColor" | "dayFullColor";

const GROUPS: { title: string; rows: { k: ColorKey; label: string; auto?: string }[] }[] = [
  { title: "Couleurs principales", rows: [{ k: "accentColor", label: "Couleur d'accent (boutons, sélection)" }, { k: "accentText", label: "Texte sur la couleur d'accent" }] },
  { title: "Fond et texte", rows: [{ k: "pageBg", label: "Fond de la page" }, { k: "calBg", label: "Fond du calendrier et des cartes" }, { k: "textColor", label: "Couleur du texte" }] },
  {
    title: "Jours et boutons",
    rows: [
      { k: "dayBg", label: "Fond des jours" },
      { k: "daySelectedBg", label: "Jour sélectionné", auto: "Suit la couleur d'accent" },
      { k: "daySelectedText", label: "Texte du jour sélectionné", auto: "Suit la couleur d'accent" },
      { k: "dayHoverBg", label: "Jour au survol", auto: "Automatique" },
      { k: "btnHoverBg", label: "Bouton au survol", auto: "Automatique (plus foncé)" },
    ],
  },
  { title: "Disponibilité des jours", rows: [{ k: "dayAvailableColor", label: "Places libres" }, { k: "dayBusyColor", label: "Presque complet" }, { k: "dayFullColor", label: "Complet" }] },
];

/** Couleurs proposées à l'étape « Votre couleur » (on peut aussi en choisir une autre). */
const ACCENTS: { c: string; l: string }[] = [
  { c: "#4f46e5", l: "Indigo" }, { c: "#2563eb", l: "Bleu" }, { c: "#0891b2", l: "Turquoise" }, { c: "#0f766e", l: "Vert d'eau" },
  { c: "#16a34a", l: "Vert" }, { c: "#65a30d", l: "Olive" }, { c: "#ca8a04", l: "Moutarde" }, { c: "#ea580c", l: "Orange" },
  { c: "#dc2626", l: "Rouge" }, { c: "#be185d", l: "Framboise" }, { c: "#9333ea", l: "Violet" }, { c: "#7c6f57", l: "Taupe" },
  { c: "#475569", l: "Ardoise" }, { c: "#18181b", l: "Noir" },
];

/** Fond de la page, en un clic : clair, teinté de la couleur choisie, ou sombre. */
const BACKDROPS: { key: string; label: string; make: (accent: string) => Partial<FullTheme> }[] = [
  { key: "clair", label: "Clair", make: () => ({ pageBg: "#f6f6f7", calBg: "#ffffff", textColor: "#18181b", dayBg: "#ffffff" }) },
  { key: "doux", label: "Doux, teinté", make: (a) => ({ pageBg: mix(a, "#ffffff", 0.07), calBg: "#ffffff", textColor: "#18181b", dayBg: "#ffffff" }) },
  { key: "sombre", label: "Sombre", make: () => ({ pageBg: "#0f0f14", calBg: "#1a1a22", textColor: "#f4f4f5", dayBg: "#22222c" }) },
];

/** Titre d'une étape du guide : numéro, titre, phrase d'aide. */
function Step({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground" aria-hidden="true">{n}</span>
      <div className="min-w-0"><p className="text-base font-semibold leading-7">{title}</p><p className="text-sm text-muted">{hint}</p></div>
    </div>
  );
}

const CHOICES = {
  radius: [{ v: "none", l: "Carré" }, { v: "sm", l: "Léger" }, { v: "md", l: "Normal" }, { v: "lg", l: "Arrondi" }],
  borderStyle: [{ v: "none", l: "Aucune" }, { v: "subtle", l: "Discrète" }, { v: "medium", l: "Moyenne" }, { v: "strong", l: "Marquée" }],
  shadowStyle: [{ v: "none", l: "Aucune" }, { v: "subtle", l: "Discrète" }, { v: "medium", l: "Moyenne" }, { v: "strong", l: "Marquée" }],
  descriptions: [{ v: "shown", l: "Sous le nom" }, { v: "info", l: "Petit « i » à cliquer" }],
  layout: [{ v: "classic", l: "Calendrier à gauche" }, { v: "split", l: "Calendrier à droite" }],
} as const;

function ColorRow({ label, value, auto, fallback, onChange }: { label: string; value: string | undefined; auto?: string; fallback: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value ?? "");
  const [prev, setPrev] = useState(value);
  // Valeur externe changée (thème, annuler…) : on resynchronise le champ texte.
  if (prev !== value) {
    setPrev(value);
    setText(value ?? "");
  }
  const id = `c-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="flex items-center gap-3 py-1.5">
      <input type="color" value={value || fallback} onChange={(e) => onChange(e.target.value)} className="size-9 shrink-0 cursor-pointer rounded-md border border-border-strong bg-surface p-0.5" aria-label={label} />
      <label htmlFor={id} className="min-w-0 flex-1 text-sm">
        {label}
        {auto && !value ? <span className="block text-xs text-muted">{auto}</span> : null}
      </label>
      <Input
        id={id}
        value={text}
        placeholder={auto ? "Auto" : ""}
        onChange={(e) => {
          setText(e.target.value);
          if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toLowerCase());
          else if (auto && e.target.value === "") onChange("");
        }}
        className="w-24 font-mono text-xs uppercase"
        maxLength={7}
        spellCheck={false}
      />
      {auto && value ? (
        <button type="button" onClick={() => onChange("")} className="text-xs font-medium text-accent hover:text-accent-hover">Auto</button>
      ) : null}
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { v: T; l: string }[]; onChange: (v: T) => void }) {
  const t = useT();
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1 sm:grid-cols-4" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} className={cn("h-8 rounded-md text-sm font-medium", value === o.v ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>
            {t(o.l)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ThemeEditor({ initial, previewUrl, locked = false, pageUrl }: { initial: FullTheme; previewUrl: string; locked?: boolean; pageUrl?: string }) {
  const t = useT();
  const [saved, setSaved] = useState(initial);
  const [hist, setHist] = useState<{ list: FullTheme[]; i: number }>({ list: [initial], i: 0 });
  const th = hist.list[hist.i]!;
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [pending, start] = useTransition();
  const [uploading, startUpload] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const dirty = JSON.stringify(th) !== JSON.stringify(saved);

  const commit = useCallback((next: FullTheme) => {
    setStatus(null);
    setHist((h) => ({ list: [...h.list.slice(0, h.i + 1), next].slice(-60), i: Math.min(h.i + 1, 59) }));
  }, []);
  const patch = (p: Partial<FullTheme>) => commit({ ...th, ...p });
  const undo = useCallback(() => setHist((h) => ({ ...h, i: Math.max(0, h.i - 1) })), []);
  const redo = useCallback(() => setHist((h) => ({ ...h, i: Math.min(h.list.length - 1, h.i + 1) })), []);

  // Aperçu en direct : la page publique (ouverte avec ?apercu=1) applique le thème reçu.
  const send = useCallback(() => {
    frame.current?.contentWindow?.postMessage({ type: "branshee-theme", vars: themeVars(th), font: fontStylesheet(th), texts: th.texts, bgImage: th.pageBgImage ?? "", layout: th.layout, descriptions: th.descriptions }, location.origin);
  }, [th]);
  useEffect(send, [send]);

  // Chaque police est montrée dans son propre dessin : on les charge ici (éditeur seulement).
  useEffect(() => {
    const id = "theme-editor-fonts";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id; link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${FONTS.filter((f) => f !== "Inter").map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@500`).join("&")}&display=swap`;
    document.head.appendChild(link);
  }, []);
  const setAccent = (c: string) => patch({ accentColor: c, accentText: readable("#ffffff", c), daySelectedBg: undefined, daySelectedText: undefined, btnHoverBg: undefined, dayHoverBg: undefined });
  const dark = th.pageBg.toLowerCase() === "#0f0f14";
  const backdrop = dark ? "sombre" : th.pageBg.toLowerCase() === "#f6f6f7" ? "clair" : th.pageBg.toLowerCase() === mix(th.accentColor, "#ffffff", 0.07) ? "doux" : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.isContentEditable || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      if (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_1fr]">
      <div className="space-y-4">
        <div className="sticky top-0 z-10 rounded-xl border border-border bg-surface p-2">
          <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={undo} disabled={hist.i === 0} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text disabled:opacity-30" aria-label={t("Annuler (Ctrl+Z)")} title={t("Annuler (Ctrl+Z)")}><Undo2 className="size-4" aria-hidden="true" /></button>
          <button type="button" onClick={redo} disabled={hist.i >= hist.list.length - 1} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text disabled:opacity-30" aria-label={t("Rétablir (Ctrl+Y)")} title={t("Rétablir (Ctrl+Y)")}><Redo2 className="size-4" aria-hidden="true" /></button>
          <button type="button" onClick={() => commit({ ...DEFAULT_THEME })} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-surface-muted hover:text-text"><RotateCcw className="size-4" aria-hidden="true" />Réinitialiser</button>
          <span className="ml-auto flex items-center gap-2">
            {dirty ? <Button variant="ghost" size="sm" onClick={() => setHist({ list: [saved], i: 0 })}>{t("Annuler")}</Button> : null}
            {locked ? (
              // Forfait gratuit : tout s'essaie dans l'aperçu ; l'enregistrement mène à l'abonnement.
              <Link href="/app/reglages/abonnement" className="inline-flex h-8 items-center rounded-lg bg-accent px-3 text-sm font-medium text-accent-foreground hover:bg-accent-hover">{t("S'abonner")}</Link>
            ) : (
            <Button
              size="sm"
              loading={pending}
              disabled={!dirty}
              onClick={() =>
                start(async () => {
                  const res = await saveTheme(th);
                  if (res.ok) { setSaved(th); setStatus({ ok: true, msg: t("Enregistré.") }); }
                  else setStatus({ ok: false, msg: res.error });
                })
              }
            >
              {t("Enregistrer")}
            </Button>
            )}
          </span>
          </div>
          {status ? <p className={cn("px-2 pt-2 text-sm", status.ok ? "text-success" : "text-danger")} role={status.ok ? "status" : "alert"}>{status.msg}</p> : null}
          <a href="#apercu" className="mt-2 flex min-h-11 items-center justify-center rounded-lg border border-border text-sm font-medium text-accent xl:hidden">Voir l&apos;aperçu de ma page ↓</a>
        </div>

        <Card className="p-4">
          <Step n={1} title="Partez d'un style tout fait" hint="Un clic modifie l'ensemble. Vous pourrez ajuster les détails ensuite." />
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" onClick={() => commit({ ...th, ...p.theme })} className="overflow-hidden rounded-lg border border-border text-left text-xs font-medium hover:border-accent">
                <span className="flex h-10" style={{ background: p.theme.pageBg }}>
                  <span className="m-2 flex-1 rounded" style={{ background: p.theme.calBg, borderRadius: p.theme.radius === "lg" ? 8 : p.theme.radius === "sm" ? 2 : 4 }}>
                    <span className="m-1.5 block h-2 w-6 rounded-sm" style={{ background: p.theme.accentColor }} />
                  </span>
                </span>
                <span className="block px-2 py-1.5" style={{ fontFamily: p.theme.font }}>{p.name}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <Step n={2} title="Votre couleur" hint="Celle de vos boutons. Prenez celle de votre logo ou de votre enseigne." />
          <div className="grid grid-cols-7 gap-2" role="radiogroup" aria-label="Couleur principale">
            {ACCENTS.map((a) => {
              const on = th.accentColor.toLowerCase() === a.c;
              return (
                <button key={a.c} type="button" role="radio" aria-checked={on} aria-label={a.l} title={a.l} onClick={() => setAccent(a.c)} className={cn("flex aspect-square min-h-9 items-center justify-center rounded-full border-2 transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-text" : "border-transparent")} style={{ background: a.c }}>
                  {on ? <Check className="size-4" style={{ color: readable("#ffffff", a.c) }} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:border-border-strong">
            <input type="color" value={th.accentColor} onChange={(e) => setAccent(e.target.value)} className="size-7 shrink-0 cursor-pointer rounded border border-border-strong bg-surface p-0.5" />
            Une autre couleur, exactement la vôtre
          </label>
          <p className="mt-4 mb-2 text-sm font-medium">Le fond de la page</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Fond de la page">
            {BACKDROPS.map((b) => {
              const v = b.make(th.accentColor);
              return (
                <button key={b.key} type="button" role="radio" aria-checked={backdrop === b.key} onClick={() => patch(v)} className={cn("overflow-hidden rounded-lg border-2 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", backdrop === b.key ? "border-accent" : "border-border hover:border-border-strong")}>
                  <span className="flex h-9 items-center justify-center" style={{ background: v.pageBg }}><span className="h-4 w-10 rounded" style={{ background: v.calBg, border: "1px solid rgba(128,128,128,.25)" }} /></span>
                  <span className="block px-2 py-1.5">{b.label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="p-4">
          <Step n={3} title="Votre police d'écriture" hint="Chaque nom est écrit dans sa police. L'aperçu change tout de suite." />
          <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto pr-1">
            {FONTS.map((f) => {
              const on = th.font === f && !th.customFontUrl;
              return (
                <button key={f} type="button" aria-pressed={on} onClick={() => patch({ font: f, customFontUrl: undefined, customFontFamily: undefined })} style={{ fontFamily: `"${f}", system-ui, sans-serif` }} className={cn("h-11 truncate rounded-lg border px-2 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent-soft font-medium text-accent-soft-foreground" : "border-border hover:border-border-strong")}>
                  {f}
                </button>
              );
            })}
          </div>
          <details className="mt-3 text-sm" open={!!th.customFontUrl}>
            <summary className="cursor-pointer font-medium text-accent">{t("Ou importez votre propre police")}</summary>
            <div className="mt-3 space-y-3">
              <Field label={t("Adresse de la police (Google Fonts ou feuille @font-face)")} htmlFor="cf-url">
                <Input id="cf-url" value={th.customFontUrl ?? ""} onChange={(e) => patch({ customFontUrl: e.target.value || undefined })} placeholder="https://fonts.googleapis.com/css2?family=…" />
              </Field>
              <Field label={t("Nom de la police (font-family)")} htmlFor="cf-family">
                <Input id="cf-family" value={th.customFontFamily ?? ""} onChange={(e) => patch({ customFontFamily: e.target.value || undefined })} placeholder="Roboto Slab" />
              </Field>
            </div>
          </details>
        </Card>

        <Card className="p-4">
          <Step n={4} title="Les formes" hint="Des coins carrés font plus sérieux, des coins ronds plus doux." />
          <Segmented label={t("Arrondi des coins")} value={th.radius} options={CHOICES.radius} onChange={(v) => patch({ radius: v })} />
        </Card>

        <Card className="p-4">
          <Step n={5} title={t("Les descriptions")} hint={t("Écrites sous chaque prestation, ou cachées derrière un petit « i » que vos clients ouvrent s'ils veulent.")} />
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Les descriptions")}>
            {CHOICES.descriptions.map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={th.descriptions === o.v} onClick={() => patch({ descriptions: o.v })} className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", th.descriptions === o.v ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted")}>{t(o.l)}</button>
            ))}
          </div>
        </Card>

        <details className="group rounded-xl border border-border bg-surface">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1"><span className="block text-base font-semibold">Aller plus loin</span><span className="block text-sm text-muted">Chaque couleur en détail, image de fond, textes, bordures, ombres.</span></span>
            <ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-border p-4">
        {GROUPS.map((g) => (
          <Card key={t(g.title)} className="p-4">
            <p className="mb-1 text-sm font-semibold">{t(g.title)}</p>
            {g.rows.map((r) => (
              <ColorRow key={r.k} label={t(r.label)} value={th[r.k]} auto={r.auto} fallback={r.k === "daySelectedBg" ? th.accentColor : r.k === "daySelectedText" ? th.accentText : r.k === "btnHoverBg" || r.k === "dayHoverBg" ? th.accentColor : "#ffffff"} onChange={(v) => patch({ [r.k]: v || undefined } as Partial<FullTheme>)} />
            ))}
            {g.title === t("Disponibilité des jours") ? (
              <div className="mt-2 flex gap-2" aria-hidden="true">
                {[{ c: th.dayAvailableColor, l: "12" }, { c: th.dayBusyColor, l: "13" }, { c: th.dayFullColor, l: "14" }].map((d) => (
                  <span key={d.l} className="flex w-12 flex-col items-center rounded-md border border-border py-1.5 text-sm font-semibold" style={{ background: th.dayBg, color: th.textColor }}>
                    {t(d.l)}
                    <span className="mt-1 size-1.5 rounded-full" style={{ background: d.c }} />
                  </span>
                ))}
              </div>
            ) : null}
          </Card>
        ))}

        <Card className="space-y-4 p-4">
          <p className="text-sm font-semibold">{t("Image de fond")}</p>
          <div className="flex flex-wrap items-center gap-3">
            {th.pageBgImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={th.pageBgImage} alt="" className="h-12 w-20 rounded-md border border-border object-cover" />
            ) : <span className="text-sm text-muted">{t("Aucune — couleur de fond uniquement.")}</span>}
            <label className="cursor-pointer text-sm font-medium text-accent hover:text-accent-hover">
              {uploading ? t("Envoi…") : th.pageBgImage ? t("Changer") : t("Ajouter une image")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const fd = new FormData();
                  fd.set("image", f);
                  startUpload(async () => {
                    const res = await uploadPageBackground(fd);
                    if (res.ok) patch({ pageBgImage: res.url });
                    else setStatus({ ok: false, msg: res.error });
                  });
                }}
              />
            </label>
            {th.pageBgImage ? <button type="button" onClick={() => patch({ pageBgImage: undefined })} className="text-sm text-muted hover:text-danger">{t("Retirer")}</button> : null}
          </div>
        </Card>

        <Card className="space-y-4 p-4">
          <p className="text-sm font-semibold">Textes</p>
          <Field label={t("Aide au-dessus du calendrier")} htmlFor="tx-help" hint={t("Ex. « Pour une urgence, appelez-nous directement. »")}>
            <Input id="tx-help" value={th.texts.calendarHelp} onChange={(e) => patch({ texts: { ...th.texts, calendarHelp: e.target.value } })} maxLength={200} />
          </Field>
          <Field label={t("Titre de l'étape créneau")} htmlFor="tx-slot">
            <Input id="tx-slot" value={th.texts.slotHeading} onChange={(e) => patch({ texts: { ...th.texts, slotHeading: e.target.value } })} placeholder={t("Choisissez un créneau")} maxLength={80} />
          </Field>
          <Field label={t("Fuseau horaire affiché")} htmlFor="tx-tz" hint={t("Laissez vide pour ne rien afficher.")}>
            <Input id="tx-tz" value={th.texts.timezone} onChange={(e) => patch({ texts: { ...th.texts, timezone: e.target.value } })} placeholder={t("Heure de Bruxelles")} maxLength={60} />
          </Field>
        </Card>

        <Card className="space-y-4 p-4">
          <Segmented label="Bordures" value={th.borderStyle} options={CHOICES.borderStyle} onChange={(v) => patch({ borderStyle: v })} />
          <Segmented label="Ombres" value={th.shadowStyle} options={CHOICES.shadowStyle} onChange={(v) => patch({ shadowStyle: v })} />
          <div>
            <p className="mb-2 text-sm font-medium">Disposition</p>
            <Select value={th.layout} onChange={(e) => patch({ layout: e.target.value as FullTheme["layout"] })} aria-label="Disposition">
              {CHOICES.layout.map((o) => <option key={o.v} value={o.v}>{t(o.l)}</option>)}
            </Select>
          </div>
        </Card>
          </div>
        </details>
      </div>

      <div className="xl:sticky xl:top-4 xl:self-start">
        <div className="mb-2 flex items-center justify-between">
          <p id="apercu" className="scroll-mt-24 text-sm font-medium">Aperçu en direct {dirty ? <span className="text-muted">{t("— non enregistré")}</span> : null}{pageUrl ? <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex items-center gap-1 font-medium text-accent hover:underline">Ouvrir ma page<ExternalLink className="size-3.5" aria-hidden="true" /></a> : null}</p>
          <div className="flex gap-1 rounded-lg bg-surface-muted p-1">
            <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")} className={cn("flex size-8 items-center justify-center rounded-md", device === "desktop" ? "bg-surface shadow-sm" : "text-muted")} aria-label={t("Aperçu ordinateur")}><Monitor className="size-4" aria-hidden="true" /></button>
            <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")} className={cn("flex size-8 items-center justify-center rounded-md", device === "mobile" ? "bg-surface shadow-sm" : "text-muted")} aria-label={t("Aperçu mobile")}><Smartphone className="size-4" aria-hidden="true" /></button>
          </div>
        </div>
        <div className={cn("mx-auto overflow-hidden rounded-xl border border-border bg-surface", device === "mobile" ? "w-[390px] max-w-full" : "w-full")}>
          <iframe ref={frame} src={previewUrl} onLoad={send} title={t("Aperçu de votre page de réservation")} className="h-[78vh] w-full" />
        </div>
      </div>
    </div>
  );
}
