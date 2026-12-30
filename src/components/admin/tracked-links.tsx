"use client";

import { useState, useTransition } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { NETWORKS, slugCode, type Network } from "@/lib/tracked-links";
import { archiveTrackedLink, createTrackedLink, setLinkViews } from "@/server/actions/tracked-links";

type R = { ok: boolean; message?: string; error?: string };
function useRun() {
  const [msg, setMsg] = useState<R | null>(null);
  const [pending, start] = useTransition();
  return { msg, pending, run: (fn: () => Promise<R>, done?: () => void) => start(async () => { const r = await fn().catch(() => ({ ok: false, error: "Action impossible. Vérifiez votre connexion." }) as R); setMsg(r); if (r.ok) done?.(); }) };
}
const Msg = ({ m }: { m: R | null }) => (m && (m.message || m.error) ? <p role={m.ok ? "status" : "alert"} className={m.ok ? "text-sm text-success" : "text-sm text-danger"}>{m.ok ? m.message : m.error}</p> : null);

export function TrackedLinkForm({ pages }: { pages: { path: string; label: string }[] }) {
  const empty = { name: "", code: "", network: "youtube" as Network, destination: "/", video: "" };
  const [f, setF] = useState(empty);
  const { msg, pending, run } = useRun();
  const code = slugCode(f.code || f.name);
  return (
    <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => createTrackedLink(f), () => setF({ ...empty, network: f.network })); }}>
      <Field label="Nom de la vidéo ou de la publication" htmlFor="tl-name"><Input id="tl-name" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Réseau" htmlFor="tl-net"><Select id="tl-net" value={f.network} onChange={(e) => setF({ ...f, network: e.target.value as Network })}>{Object.entries(NETWORKS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Fin du lien (facultatif)" htmlFor="tl-code" hint={code ? `skydev.be/v/${code}` : "Proposée d'après le nom."}><Input id="tl-code" value={f.code} maxLength={40} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
      <Field label="Page où le lien mène" htmlFor="tl-dest"><Select id="tl-dest" value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })}>{pages.map((p) => <option key={p.path} value={p.path}>{p.label}</option>)}</Select></Field>
      {f.network === "youtube" ? <Field label="Adresse de la vidéo YouTube (facultatif)" htmlFor="tl-video" hint="Ses vues se relèvent alors automatiquement." className="sm:col-span-2"><Input id="tl-video" value={f.video} placeholder="https://youtu.be/…" onChange={(e) => setF({ ...f, video: e.target.value })} /></Field> : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><Button type="submit" loading={pending} disabled={!code}>Créer le lien</Button><Msg m={msg} /></div>
    </form>
  );
}

export function TrackedLinkActions({ id, url, auto, views }: { id: string; url: string; auto: boolean; views: number | null }) {
  const [copied, setCopied] = useState(false);
  const [n, setN] = useState(views === null ? "" : String(views));
  const { msg, pending, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})}>{copied ? "Copié" : "Copier le lien"}</Button>
      {!auto ? (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(() => setLinkViews(id, Number(n))); }}>
          <label htmlFor={`v-${id}`} className="text-sm text-muted">Vues</label>
          <Input id={`v-${id}`} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} className="w-28" />
          <Button size="sm" type="submit" variant="secondary" disabled={!n || pending}>Enregistrer</Button>
        </form>
      ) : null}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => archiveTrackedLink(id))}>Retirer de la liste</Button>
      <Msg m={msg} />
    </div>
  );
}
