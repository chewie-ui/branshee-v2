"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { FEATURES, FEATURE_KEYS, KINDS, PRESETS, prospectMessages, type FeatureKey, type Kind } from "@/lib/prospect-pages";
import { archiveProspectPage, saveProspectPage } from "@/server/actions/prospect-pages";

type Item = { name: string; detail: string; price: string };
export type ProspectFormValues = {
  id?: string;
  businessName: string; kind: Kind; sector: string; city: string; contactName: string; accent: string; photoUrl: string; message: string;
  items: Item[]; features: FeatureKey[];
};
const EMPTY: ProspectFormValues = { businessName: "", kind: "rdv", sector: "", city: "", contactName: "", accent: "#2563eb", photoUrl: "", message: "", items: [], features: ["rdv", "rappels", "avis", "site"] };

/** Créer ou modifier une page de proposition (préréglages par métier, tout modifiable). */
export function ProspectPageForm({ initial, onDone }: { initial?: ProspectFormValues; onDone?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<ProspectFormValues>(initial ?? EMPTY);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof ProspectFormValues>(k: K, val: ProspectFormValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const preset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setV((x) => ({ ...x, kind: p.kind, accent: p.accent, features: [...p.features], sector: x.sector || p.label.split(" /")[0]!, items: x.items.length ? x.items : p.items.map((i) => ({ name: i.name, detail: i.detail ?? "", price: i.price ?? "" })) }));
  };
  const toggle = (f: FeatureKey) => set("features", v.features.includes(f) ? v.features.filter((x) => x !== f) : v.features.length >= 6 ? v.features : [...v.features, f]);
  const setItem = (i: number, k: keyof Item, val: string) => set("items", v.items.map((it, j) => (j === i ? { ...it, [k]: val } : it)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveProspectPage(v.id ?? null, { ...v, items: v.items.filter((i) => i.name.trim()) });
      setMsg(r.ok ? { ok: true, text: r.message ?? "Enregistré." } : { ok: false, text: r.error ?? "Erreur." });
      if (r.ok) {
        if (!v.id) setV(EMPTY);
        router.refresh();
        onDone?.();
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5 p-5">
      {!v.id ? (
        <div>
          <p className="mb-2 text-sm font-medium">Partir d&apos;un métier</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(PRESETS).map(([k, p]) => (
              <button key={k} type="button" onClick={() => preset(k)} className="min-h-9 rounded-full border border-border-strong px-3 text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{p.label}</button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom du commerce" htmlFor="pp-name"><Input id="pp-name" value={v.businessName} onChange={(e) => set("businessName", e.target.value)} required maxLength={80} placeholder="Chez Maddy" /></Field>
        <Field label="Prénom du gérant (facultatif)" htmlFor="pp-contact" hint="Pour « Bonjour Maddy, »"><Input id="pp-contact" value={v.contactName} onChange={(e) => set("contactName", e.target.value)} maxLength={60} /></Field>
        <Field label="Ce qu'on montre" htmlFor="pp-kind">
          <Select id="pp-kind" value={v.kind} onChange={(e) => set("kind", e.target.value as Kind)}>
            {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Métier (affiché)" htmlFor="pp-sector"><Input id="pp-sector" value={v.sector} onChange={(e) => set("sector", e.target.value)} maxLength={60} placeholder="Friterie" /></Field>
        <Field label="Ville" htmlFor="pp-city"><Input id="pp-city" value={v.city} onChange={(e) => set("city", e.target.value)} maxLength={60} placeholder="Wavre" /></Field>
        <Field label="Couleur du commerce" htmlFor="pp-accent" hint="Reprenez la couleur de leur enseigne ou de leur logo">
          <div className="flex items-center gap-2">
            <input id="pp-accent" type="color" value={v.accent} onChange={(e) => set("accent", e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-border-strong bg-surface" />
            <Input aria-label="Code couleur" value={v.accent} onChange={(e) => set("accent", e.target.value)} maxLength={7} className="max-w-[120px] font-mono" />
          </div>
        </Field>
        <Field label="Photo (facultatif)" htmlFor="pp-photo" hint="Lien https d'une photo de leur devanture ou de leur site" className="sm:col-span-2"><Input id="pp-photo" type="url" value={v.photoUrl} onChange={(e) => set("photoUrl", e.target.value)} maxLength={800} placeholder="https://…" /></Field>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">{v.kind === "boutique" ? "Leur carte (produits)" : "Leurs prestations"} <span className="font-normal text-muted">· 8 max, avec leurs vrais noms et prix si vous les avez</span></legend>
        <div className="space-y-2">
          {v.items.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <Input aria-label={`Nom ${i + 1}`} value={it.name} onChange={(e) => setItem(i, "name", e.target.value)} maxLength={60} placeholder="Nom" />
              <Input aria-label={`Détail ${i + 1}`} value={it.detail} onChange={(e) => setItem(i, "detail", e.target.value)} maxLength={30} placeholder="45 min" />
              <Input aria-label={`Prix ${i + 1}`} value={it.price} onChange={(e) => setItem(i, "price", e.target.value)} maxLength={20} placeholder="35 €" />
              <button type="button" onClick={() => set("items", v.items.filter((_, j) => j !== i))} aria-label={`Retirer ${it.name || "la ligne"}`} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-4" aria-hidden="true" /></button>
            </div>
          ))}
        </div>
        {v.items.length < 8 ? <Button type="button" variant="secondary" size="sm" className="mt-2" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => set("items", [...v.items, { name: "", detail: "", price: "" }])}>Ajouter une ligne</Button> : null}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Atouts mis en avant <span className="font-normal text-muted">· {v.features.length}/6</span></legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_KEYS.map((f) => (
            <label key={f} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="checkbox" checked={v.features.includes(f)} onChange={() => toggle(f)} disabled={!v.features.includes(f) && v.features.length >= 6} className="size-4 accent-[var(--color-accent)]" />
              {FEATURES[f].title}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Petit mot personnel (facultatif)" htmlFor="pp-msg" hint="Affiché sur la page, signé Quentin. Ex. : « Je suis passé chez vous mardi, vous m'aviez dit que le téléphone sonnait sans arrêt le samedi… »">
        <Textarea id="pp-msg" value={v.message} onChange={(e) => set("message", e.target.value)} maxLength={600} rows={3} />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>{v.id ? "Enregistrer" : "Créer la page"}</Button>
        {msg ? <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </div>
    </form>
  );
}

/** Copier le lien et les messages prêts à envoyer ; archiver. */
export function ProspectPageActions({ id, url, businessName, contactName, kind, archived }: { id: string; url: string; businessName: string; contactName: string | null; kind: Kind; archived: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState<string | null>(null);
  const m = prospectMessages({ businessName, contactName, kind }, url);
  const copy = (label: string, text: string) => navigator.clipboard?.writeText(text).then(() => { setCopied(label); setTimeout(() => setCopied(null), 2000); });
  const btn = "inline-flex min-h-8 items-center rounded-md border border-border-strong px-2.5 text-xs font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!archived ? (
        <>
          <button type="button" className={btn} onClick={() => copy("lien", url)}>Copier le lien</button>
          <button type="button" className={btn} onClick={() => copy("WhatsApp/SMS", m.sms)}>Message WhatsApp / SMS</button>
          <button type="button" className={btn} onClick={() => copy("e-mail", `Objet : ${m.emailSubject}\n\n${m.email}`)}>E-mail</button>
        </>
      ) : null}
      <button type="button" className={btn} disabled={pending} onClick={() => start(async () => { await archiveProspectPage(id, !archived); router.refresh(); })}>{archived ? "Réactiver" : "Archiver"}</button>
      <span className="text-xs text-success" role="status" aria-live="polite">{copied ? `Copié : ${copied}` : ""}</span>
    </div>
  );
}
