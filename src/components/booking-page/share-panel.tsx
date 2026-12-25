"use client";

import { useEffect, useState, useTransition } from "react";
import { Calendar, Check, Copy, Download, Link2, MessageCircle, MousePointerClick, PenLine } from "lucide-react";
import QRCode from "qrcode";
import { CopyLink } from "@/components/app/copy-link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { PLATFORMS, embedCode, type EmbedFormat } from "@/lib/embed-platforms";
import { saveEmbed, saveSlug } from "@/server/actions/booking-page";
import { useT } from "@/components/app-locale";

/** L'adresse de la page : la copier, ou la changer sur place. `open` : le changement est déjà ouvert (lien « Changer l'adresse »). */
export function SlugCard({ origin, slug, prefix = "", open = false }: { origin: string; slug: string; prefix?: string; open?: boolean }) {
  const t = useT();
  const [saved, setSaved] = useState(slug);
  const [value, setValue] = useState(slug);
  const [editing, setEditing] = useState(open);
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const base = `${origin.replace(/^https?:\/\//, "")}${prefix}/`;
  const stop = () => { setEditing(false); setValue(saved); setStatus(null); };
  return (
    <Card id="adresse" className="scroll-mt-28">
      <CardHeader title={t("L'adresse de votre page")} description={t("À partager sur Google, Instagram ou WhatsApp.")} action={editing ? undefined : <Button variant="secondary" icon={<PenLine className="size-4" aria-hidden="true" />} onClick={() => { setEditing(true); setStatus(null); }}>{t("Changer l'adresse")}</Button>} />
      <div className="space-y-4 p-5">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const res = await saveSlug(value);
                if (res.ok) { setSaved(res.slug!); setValue(res.slug!); setEditing(false); setStatus({ ok: true, msg: t("Adresse modifiée.") }); }
                else setStatus({ ok: false, msg: res.error });
              });
            }}
          >
            <label htmlFor="slug" className="mb-1.5 block text-base font-medium">{t("Nouvelle adresse")}</label>
            <div className="flex flex-col overflow-hidden rounded-xl border border-border-strong focus-within:border-accent sm:flex-row">
              <span className="flex items-center bg-surface-muted px-4 py-2 text-base whitespace-nowrap text-muted">{base}</span>
              <input id="slug" value={value} onChange={(e) => { setValue(e.target.value); setStatus(null); }} maxLength={60} autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="slug-note" className="h-12 w-full min-w-0 shrink-0 border-0! bg-surface px-4 text-base outline-none! sm:w-auto sm:flex-1" />
            </div>
            <p id="slug-note" className="mt-2 text-base text-muted">{t("L'ancien lien ne fonctionnera plus : changez-le partout où vous l'avez partagé.")}</p>
            {status ? <p className="mt-2 text-base font-medium text-danger" role="alert">{status.msg}</p> : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={stop} type="button" disabled={pending}>{t("Annuler")}</Button>
              <Button type="submit" loading={pending} disabled={!value.trim() || value.trim() === saved}>{t("Enregistrer")}</Button>
            </div>
          </form>
        ) : (
          <>
            <CopyLink url={`${origin}${prefix}/${saved}`} trackShare />
            {status ? <p className="text-base font-medium text-success" role="status">{status.msg}</p> : null}
          </>
        )}
      </div>
    </Card>
  );
}

export function QrCard({ url, name }: { url: string; name: string }) {
  const t = useT();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { width: 600, margin: 2, errorCorrectionLevel: "M" }).then((d) => alive && setSrc(d)).catch(() => {});
    return () => { alive = false; };
  }, [url]);
  return (
    <Card>
      <CardHeader title={t("QR code")} description={t("À imprimer pour votre salle d'attente, vitrine ou flyers : il ouvre directement votre page.")} />
      <div className="flex flex-col items-center gap-4 p-5 sm:flex-row">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={`QR code vers la page de réservation de ${name}`} className="size-40 rounded-lg border border-border bg-white" />
        ) : <span className="size-40 animate-pulse rounded-lg bg-surface-muted" />}
        <div className="space-y-2 text-sm text-muted">
          <p>{t("Scannez-le avec votre téléphone pour vérifier.")}</p>
          {src ? (
            <a href={src} download={`qr-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 font-medium text-text hover:bg-surface-muted">
              <Download className="size-4" aria-hidden="true" />
              {t("Télécharger (PNG)")}
            </a>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

const FORMATS: { k: EmbedFormat; t: string; d: string; icon: typeof Calendar }[] = [
  { k: "inline", t: "Calendrier dans la page", d: "Le calendrier s'affiche directement à l'endroit choisi.", icon: Calendar },
  { k: "popup", t: "Bouton « Prendre rendez-vous »", d: "Un bouton qui ouvre le calendrier par-dessus la page.", icon: MousePointerClick },
  { k: "bubble", t: "Bulle flottante", d: "Un bouton fixé dans un coin, sur toutes les pages du site.", icon: MessageCircle },
  { k: "link", t: "Lien simple", d: "Un bouton qui ouvre votre page de réservation. Fonctionne partout.", icon: Link2 },
];
const SECTIONS = [
  { k: "profile", l: "Profil" },
  { k: "reviews", l: "Avis" },
  { k: "about", l: "À propos" },
  { k: "hours", l: "Horaires" },
];

export function EmbedBuilder({ origin, slug, prefix = "", accent, initial }: { origin: string; slug: string; prefix?: string; accent: string; initial: { title: string; fontUrl: string; fontFamily: string } }) {
  const t = useT();
  const [format, setFormat] = useState<EmbedFormat>("inline");
  const [plat, setPlat] = useState("wordpress");
  const platform = PLATFORMS.find((p) => p.key === plat) ?? PLATFORMS[PLATFORMS.length - 1]!;
  const [noScript, setNoScript] = useState(!platform.script);
  const [sections, setSections] = useState<string[]>(["booking", "profile", "reviews", "about", "hours"]);
  const [label, setLabel] = useState(t("Prendre rendez-vous"));
  const [color, setColor] = useState(accent);
  const [side, setSide] = useState<"left" | "right">("right");
  const [width, setWidth] = useState("100%");
  const [height, setHeight] = useState(800);
  const [look, setLook] = useState(initial);
  const [savedLook, setSavedLook] = useState(initial);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const overlay = format === "popup" || format === "bubble";
  const autoHeight = platform.script && !noScript;
  const code = embedCode({ origin, pageUrl: `${origin}${prefix}/${slug}`, format, sections, autoHeight, width, height, label, color, side });
  const note = overlay ? platform.noteScript : platform.note;
  const blocked = overlay && platform.overlay === false;

  return (
    <Card>
      <CardHeader title={t("Intégrer à votre site web")} description={t("Trois étapes : la forme, votre outil, puis le code à copier.")} />
      <div className="space-y-8 p-5">
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold"><span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">1</span>{t("Sous quelle forme ?")}</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {FORMATS.map((f) => (
              <button key={f.k} type="button" aria-pressed={format === f.k} onClick={() => setFormat(f.k)} className={cn("flex gap-3 rounded-lg border p-3 text-left", format === f.k ? "border-accent bg-accent-soft" : "border-border-strong hover:border-accent")}>
                <f.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  <span className="block text-sm font-medium">{t(f.t)}</span>
                  <span className="block text-sm text-muted">{t(f.d)}</span>
                </span>
              </button>
            ))}
          </div>
          {format !== "inline" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label={t("Texte du bouton")} htmlFor="emb-label">
                <Input id="emb-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} />
              </Field>
              <Field label={t("Couleur du bouton")} htmlFor="emb-color">
                <input id="emb-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-full cursor-pointer rounded-lg border border-border-strong bg-surface p-1" />
              </Field>
              {format === "bubble" ? (
                <Field label={t("Côté de la bulle")} htmlFor="emb-side">
                  <Select id="emb-side" value={side} onChange={(e) => setSide(e.target.value as "left" | "right")}>
                    <option value="right">{t("À droite")}</option>
                    <option value="left">{t("À gauche")}</option>
                  </Select>
                </Field>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold"><span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">2</span>{t("Où voulez-vous l'intégrer ?")}</h3>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <button key={p.key} type="button" aria-pressed={plat === p.key} onClick={() => { setPlat(p.key); setNoScript(!p.script); }} className={cn("rounded-full border px-3 py-1.5 text-sm font-medium", plat === p.key ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border text-muted hover:text-text")}>
                {p.name}
              </button>
            ))}
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {platform.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          {blocked || note ? <p className={cn("rounded-lg p-3 text-sm", blocked ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>{note}</p> : null}
          {format === "inline" ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={noScript || !platform.script} disabled={!platform.script} onChange={(e) => setNoScript(e.target.checked)} className="size-4 accent-[var(--accent)]" />
              {t("Mon site n'accepte pas le JavaScript (hauteur fixe)")}
            </label>
          ) : null}
        </section>

        {format !== "link" ? (
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 font-semibold"><span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">3</span>{t("Qu'affiche-t-on ?")}</h3>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full border border-accent bg-accent-soft px-3 py-1.5 text-sm font-medium text-accent-soft-foreground">{t("Calendrier (inclus)")}</span>
              {SECTIONS.map((s) => {
                const on = sections.includes(s.k);
                return (
                  <button key={s.k} type="button" aria-pressed={on} onClick={() => setSections((l) => (on ? l.filter((x) => x !== s.k) : [...l, s.k]))} className={cn("rounded-full border px-3 py-1.5 text-sm font-medium", on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border text-muted hover:text-text")}>
                    {t(s.l)}
                  </button>
                );
              })}
            </div>
            <details className="rounded-lg border border-border p-3 text-sm">
              <summary className="cursor-pointer font-medium">{t("Apparence et dimensions")}</summary>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t("Titre affiché au-dessus du calendrier")} htmlFor="emb-title" className="sm:col-span-2">
                  <Input id="emb-title" value={t(look.title)} onChange={(e) => { setLook({ ...look, title: e.target.value }); setStatus(null); }} maxLength={80} placeholder={t("Prenez rendez-vous en ligne")} />
                </Field>
                <Field label={t("Police personnalisée (adresse)")} htmlFor="emb-font-url">
                  <Input id="emb-font-url" value={look.fontUrl} onChange={(e) => { setLook({ ...look, fontUrl: e.target.value }); setStatus(null); }} placeholder="https://fonts.googleapis.com/css2?family=…" />
                </Field>
                <Field label={t("Nom de la police")} htmlFor="emb-font-family">
                  <Input id="emb-font-family" value={look.fontFamily} onChange={(e) => { setLook({ ...look, fontFamily: e.target.value }); setStatus(null); }} placeholder={t("Ex. celle de votre site")} />
                </Field>
                {format === "inline" ? (
                  <>
                    <Field label="Largeur" htmlFor="emb-w" hint={t("100% ou un nombre de pixels.")}>
                      <Input id="emb-w" value={width} onChange={(e) => setWidth(e.target.value)} maxLength={8} />
                    </Field>
                    {!autoHeight ? (
                      <Field label={t("Hauteur (px)")} htmlFor="emb-h">
                        <Input id="emb-h" type="number" min={400} max={3000} value={height} onChange={(e) => setHeight(Number(e.target.value) || 800)} />
                      </Field>
                    ) : null}
                  </>
                ) : null}
                <div className="flex items-center gap-3 sm:col-span-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={pending}
                    disabled={JSON.stringify(look) === JSON.stringify(savedLook)}
                    onClick={() =>
                      start(async () => {
                        const res = await saveEmbed(look);
                        if (res.ok) { setSavedLook(look); setStatus({ ok: true, msg: t("Titre et police enregistrés.") }); }
                        else setStatus({ ok: false, msg: res.error });
                      })
                    }
                  >
                    {t("Enregistrer le titre et la police")}
                  </Button>
                  {status ? <span className={cn("text-sm", status.ok ? "text-success" : "text-danger")}>{status.msg}</span> : null}
                </div>
              </div>
            </details>
          </section>
        ) : null}

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">{t("Copiez ce code")}</h3>
            <Button
              size="sm"
              disabled={blocked}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(code);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  /* presse-papiers indisponible : le code reste sélectionnable */
                }
              }}
              icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            >
              {copied ? "Copié" : t("Copier le code")}
            </Button>
          </div>
          <pre className={cn("max-h-80 overflow-auto rounded-lg bg-surface-muted p-3 text-xs", blocked && "opacity-50")}><code>{code}</code></pre>
        </section>
      </div>
    </Card>
  );
}
