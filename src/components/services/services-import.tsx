"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ImagePlus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { ImportedService } from "@/lib/service-import";
import { importServices, scanServices } from "@/server/actions/service-import";

/** Capture réduite dans le navigateur (2000 px, JPEG) : rapide à envoyer et lisible par l'IA. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 3_500_000) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.9));
  } catch {
    return file;
  }
}

type Row = ImportedService & { keep: boolean; price: string; duration: string };
const euros = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ",").replace(/,00$/, ""));

/** Captures d'écran → l'IA lit les prestations → on vérifie → on ajoute. */
/** `back` : où revenir après l'import (le guide « Ma page de rendez-vous » reprend à l'étape suivante). */
export function ServicesImport({ back = "/app/prestations" }: { back?: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [existing, setExisting] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const read = () => start(async () => {
    setError(null);
    const fd = new FormData();
    for (const f of files) fd.append("images", await shrink(f), f.name);
    const r = await scanServices(fd).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
    if (!r.ok) return setError(r.error);
    setExisting(r.existing);
    setRows(r.items.map((s) => ({ ...s, keep: !r.existing.includes(s.name.toLowerCase()), price: euros(s.priceCents), duration: String(s.durationMin) })));
  });

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs!.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const chosen = (rows ?? []).filter((r) => r.keep);

  const save = () => start(async () => {
    setError(null);
    const items = chosen.map((r) => {
      const p = r.price.trim() ? Math.round(Number(r.price.replace(/\s|€/g, "").replace(",", ".")) * 100) : null;
      return { name: r.name, description: r.description, category: r.category, durationMin: Number(r.duration), priceCents: p != null && Number.isFinite(p) ? p : null };
    });
    const r = await importServices(items).catch(() => ({ ok: false as const, error: "Enregistrement impossible. Vérifiez votre connexion." }));
    if (!r.ok) return setError(r.error);
    setDone(r.message);
    router.push(back);
    router.refresh();
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="1. Vos captures d'écran" description="Faites des captures de votre ancienne page de réservation, de votre carte de prix ou de votre site. Jusqu'à 6 images : l'IA lit les noms, descriptions, durées et prix." />
        <div className="space-y-4 p-5">
          <label htmlFor="svc-imgs" className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-strong p-6 text-center hover:border-accent focus-within:outline-2 focus-within:outline-accent">
            <ImagePlus className="size-7 text-accent" aria-hidden="true" />
            <span className="font-medium">{files.length ? `${files.length} image${files.length > 1 ? "s" : ""} choisie${files.length > 1 ? "s" : ""}` : "Choisir des captures"}</span>
            <span className="text-sm text-muted">{files.length ? files.map((f) => f.name).join(", ") : "JPG, PNG ou WebP"}</span>
            <input id="svc-imgs" type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { setFiles([...(e.target.files ?? [])].slice(0, 6)); setRows(null); setError(null); }} />
          </label>
          <Button onClick={read} loading={pending && !rows} disabled={!files.length || pending} icon={<Sparkles className="size-4" aria-hidden="true" />}>Lire mes prestations</Button>
        </div>
      </Card>

      {error ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}
      {done ? <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success" role="status">{done}</p> : null}

      {rows ? (
        <Card>
          <CardHeader title={`2. Vérifiez (${rows.length} trouvée${rows.length > 1 ? "s" : ""})`} description="Corrigez si besoin, décochez ce que vous ne voulez pas. Les lignes en orange sont à vérifier (durée ou prix pas lu)." />
          <ul className="divide-y divide-border">
            {rows.map((r, i) => {
              const dup = existing.includes(r.name.toLowerCase());
              return (
                <li key={i} className={cn("grid gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)]", !r.keep && "opacity-50", r.uncertain && r.keep && "bg-warning-soft/40")}>
                  <input type="checkbox" className="mt-2 size-4" checked={r.keep} onChange={(e) => set(i, { keep: e.target.checked })} aria-label={`Ajouter ${r.name}`} />
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_96px_96px]">
                    <Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Nom" />
                    <Input value={r.category} onChange={(e) => set(i, { category: e.target.value })} placeholder="Catégorie" aria-label="Catégorie" />
                    <div className="flex items-center gap-1"><Input inputMode="numeric" value={r.duration} onChange={(e) => set(i, { duration: e.target.value.replace(/\D/g, "") })} aria-label="Durée en minutes" /><span className="text-xs text-muted">min</span></div>
                    <div className="flex items-center gap-1"><Input inputMode="decimal" value={r.price} onChange={(e) => set(i, { price: e.target.value })} placeholder="—" aria-label="Prix en euros" /><span className="text-xs text-muted">€</span></div>
                    <textarea value={r.description} onChange={(e) => set(i, { description: e.target.value })} rows={2} placeholder="Description (facultatif)" className="rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm sm:col-span-4" aria-label="Description" />
                    {dup ? <p className="flex items-center gap-1 text-xs text-warning sm:col-span-4"><AlertTriangle className="size-3.5" aria-hidden="true" />Une prestation porte déjà ce nom chez vous.</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-border p-4">
            <Button onClick={save} loading={pending && !!rows} disabled={!chosen.length || pending}>Ajouter {chosen.length} prestation{chosen.length > 1 ? "s" : ""}</Button>
            <Button variant="ghost" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setRows(null)} disabled={pending}>Recommencer</Button>
            <p className="text-sm text-muted">Toute l&apos;équipe pourra les faire. Vous changerez les détails ensuite, prestation par prestation.</p>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
