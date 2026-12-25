"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleAlert, CircleCheck, FileText, Loader2, Plus, ScanLine, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { BE_RATES, checkPiece, fillLine, isOssVat, lineDraft, pieceTotals, toCents, vatNumberOk, type Issue } from "@/lib/expense-check";
import { EXPENSE_CATEGORIES, vatShare } from "@/lib/expenses";
import { deleteExpense } from "@/server/actions/expenses";
import { addSaleByHand, deleteSaleAction, scanPiece, scanSale, validatePieceAction, validateSaleAction } from "@/server/actions/expense-pieces";
import { shrink } from "@/lib/shrink-image";

type Line = { rate: number; base: number; vat: number };
export type Piece = { id: string; source: string; date: string; supplier: string; supplierVat: string; number: string; category: string; description: string; credit: boolean; lines: Line[]; issues: Issue[]; reverseCharge: string | null; reverseRate: number | null; proofType: string | null; hasProof: boolean };
type Upload = { name: string; state: "reading" | "done" | "check" | "error"; text: string };

const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

/**
 * Pièces d'achat automatiques : ajouter des photos ou PDF (lus deux fois, contrôlés), et vérifier celles qui posent
 * une question. Une pièce n'entre dans la comptabilité que validée — par les contrôles quand tout est sûr, sinon ici.
 */
type Kind = "purchase" | "sale";
const KIND = {
  purchase: { add: "Ajouter des pièces", title: "Ajouter des tickets et factures d'achat", intro: "Photo ou PDF : Skydev l'analyse et la classe.", party: "Fournisseur", partyVat: "N° de TVA du fournisseur", checkTitle: "Corrigez si besoin, puis validez.", proof: (id: string) => `/app/depenses/${id}/justificatif`, partyWord: "fournisseur" as const },
  sale: { add: "Ajouter une facture faite ailleurs", title: "Factures faites ailleurs (Word, autre logiciel, carnet…)", intro: "Photo ou PDF de vos factures de vente faites hors de Skydev. Elles sont lues deux fois et vérifiées : si tout est correct, elles sont automatiquement intégrées à votre TVA, votre chiffre d'affaires et votre listing ; sinon, Skydev vous pose la question.", party: "Client", partyVat: "N° de TVA du client (vide pour un particulier)", checkTitle: "Ces ventes ne comptent pas encore dans votre comptabilité. Répondez aux questions en corrigeant les champs, puis validez.", proof: (id: string) => `/app/factures/externes/${id}/piece`, partyWord: "client" as const },
} satisfies Record<Kind, unknown>;

export function PiecesInbox({ pieces, canManage, scan, today, kind = "purchase" }: { pieces: Piece[]; canManage: boolean; scan: boolean; today: string; kind?: Kind }) {
  const k = KIND[kind];
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const manualInput = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const busy = uploads.some((u) => u.state === "reading");
  const [openId, setOpenId] = useState<string | null>(null);

  const add = async (files: FileList | null, manual = false) => {
    const list = [...(files ?? [])].slice(0, 20);
    if (!list.length) return;
    setUploads(list.map((f) => ({ name: f.name, state: "reading", text: "Lecture…" })));
    for (let i = 0; i < list.length; i++) {
      const f = list[i]!;
      const fd = new FormData();
      const blob = await shrink(f);
      fd.set("file", blob, f.name);
      const r = await (manual ? addSaleByHand : kind === "sale" ? scanSale : scanPiece)(fd).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      const u: Upload = !r.ok ? { name: f.name, state: "error", text: r.error } : manual ? { name: f.name, state: "check", text: "ajoutée : recopiez ses informations ci-dessous (n°, client, montants), puis validez." } : r.validated ? { name: f.name, state: "done", text: `${r.supplier ?? "Pièce"} : tout est juste, validée automatiquement.` } : { name: f.name, state: "check", text: `${r.supplier ?? "Pièce"} : ${r.questions} point${r.questions > 1 ? "s" : ""} à vérifier ci-dessous.` };
      setUploads((all) => all.map((x, k) => (k === i ? u : x)));
      router.refresh();
    }
    if (input.current) input.current.value = "";
    if (manualInput.current) manualInput.current.value = "";
  };

  return (
    <div className={cn("space-y-4", (kind === "sale" || uploads.length > 0 || pieces.length > 0) && "mb-6")}>
      {canManage && scan && kind === "purchase" ? (
        <>
          {/* Ouvert depuis « Nouvelle dépense › Plusieurs tickets à la fois ». */}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" id="pieces-file" tabIndex={-1} aria-hidden="true" onChange={(e) => void add(e.target.files)} disabled={busy} />
          {uploads.length ? <Card className="px-5 pt-1 pb-5">
          {uploads.length ? (
            <ul className="mt-4 space-y-1.5 text-sm" aria-live="polite">
              {uploads.map((u, i) => (
                <li key={i} className="flex items-start gap-2">
                  {u.state === "reading" ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted" aria-hidden="true" /> : u.state === "done" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : <CircleAlert className={cn("mt-0.5 size-4 shrink-0", u.state === "error" ? "text-danger" : "text-warning")} aria-hidden="true" />}
                  <span><span className="font-medium">{u.name}</span> — <span className={u.state === "error" ? "text-danger" : "text-muted"}>{u.text}</span></span>
                </li>
              ))}
            </ul>
          ) : null}
          </Card> : null}
        </>
      ) : null}
      {canManage && kind === "sale" ? (
        <Card className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="font-medium">{k.title}</p>
              <p className="mt-1 text-sm text-muted">{k.intro}</p>
            </div>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" id="pieces-file" onChange={(e) => void add(e.target.files)} disabled={busy} />
            <div className="flex flex-col gap-2 sm:items-end">
              {scan ? <Button onClick={() => input.current?.click()} loading={busy} icon={<ScanLine className="size-4" aria-hidden="true" />}>{k.add}</Button> : null}
              {kind === "sale" ? (
                <>
                  <input ref={manualInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" id="pieces-file-manual" onChange={(e) => void add(e.target.files, true)} disabled={busy} />
                  <Button variant="secondary" onClick={() => manualInput.current?.click()} disabled={busy}>Ajouter le PDF, je remplis moi-même</Button>
                </>
              ) : null}
            </div>
          </div>
          {uploads.length ? (
            <ul className="mt-4 space-y-1.5 text-sm" aria-live="polite">
              {uploads.map((u, i) => (
                <li key={i} className="flex items-start gap-2">
                  {u.state === "reading" ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted" aria-hidden="true" /> : u.state === "done" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : <CircleAlert className={cn("mt-0.5 size-4 shrink-0", u.state === "error" ? "text-danger" : "text-warning")} aria-hidden="true" />}
                  <span><span className="font-medium">{u.name}</span> — <span className={u.state === "error" ? "text-danger" : "text-muted"}>{u.text}</span></span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      {pieces.length ? (
        <Card>
          <CardHeader title={`À vérifier (${pieces.length})`} description={k.checkTitle} />
          <div className="divide-y divide-border">
            {pieces.map((p) => <PieceRow key={p.id} piece={p} open={(openId ?? pieces[0]!.id) === p.id} onToggle={(on) => setOpenId(on ? p.id : "")} canManage={canManage} today={today} kind={kind} />)}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** Une pièce à la fois : les autres restent sur une ligne, avec ce qu'il reste à vérifier. */
function PieceRow({ piece, open, onToggle, ...rest }: { piece: Piece; open: boolean; onToggle: (on: boolean) => void; canManage: boolean; today: string; kind: Kind }) {
  const total = piece.lines.reduce((n, l) => n + l.base + l.vat, 0);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => onToggle(!open)} className="flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <span className="min-w-0 flex-1"><span className="block font-medium break-words">{piece.supplier || "Pièce sans nom"}</span><span className="block text-sm text-muted">{piece.date.split("-").reverse().join("/")} · {piece.issues.length ? `${piece.issues.length} point${piece.issues.length > 1 ? "s" : ""} à vérifier` : "prête à valider"}</span></span>
        <span className="shrink-0 font-medium tabular-nums">{eur(total)}</span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? <PieceCard piece={piece} {...rest} /> : null}
    </div>
  );
}

function PieceCard({ piece, canManage, today, kind }: { piece: Piece; canManage: boolean; today: string; kind: Kind }) {
  const router = useRouter();
  const k = KIND[kind];
  const sale = kind === "sale";
  const [f, setF] = useState({ supplier: piece.supplier, supplierVat: piece.supplierVat, number: piece.number, date: piece.date, category: piece.category === "Autre" && piece.issues.some((i) => i.field === "category") ? "" : piece.category, description: piece.description });
  const [lines, setLines] = useState(() => (piece.lines.length ? piece.lines : [{ rate: 21, base: 0, vat: 0 }]).map(lineDraft));
  const fill = (i: number, field: "rate" | "base" | "vat" | "ttc", value: string) => setLines((all) => all.map((x, k) => (k === i ? fillLine(x, field, value) : x)));
  const [notDup, setNotDup] = useState(false);
  const [zeroOk, setZeroOk] = useState(false);
  const [rcPicked, setRc] = useState<string>(piece.reverseCharge ?? "");
  const [rcRate, setRcRate] = useState<number>(piece.reverseRate ?? 21);
  const [issues, setIssues] = useState<Issue[]>(piece.issues);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const parsed = lines.map((l) => ({ rate: Number(l.rate), base: toCents(l.base), vat: toCents(l.vat) }));
  const valid = parsed.every((l) => l.base != null && l.vat != null && l.base >= 0 && l.vat >= 0);
  const t = valid ? pieceTotals(parsed as Line[]) : null;
  // Contrôles refaits en direct pendant la correction (le serveur les refait à la validation).
  const live = valid ? checkPiece({ ...f, supplierVat: f.supplierVat || null, number: f.number || null, currency: "EUR", lines: parsed as Line[], total: t!.amount, uncertain: [], readable: true }, today, { party: k.partyWord, zeroOk }) : [];
  const zero = !sale && t?.amount === 0;
  // Un n° « EU… » est réservé aux entreprises hors UE : la réponse est connue d'avance (modifiable).
  const rc = rcPicked || (!sale && isOssVat(f.supplierVat) ? "non_eu" : "");
  const has = (field: string) => issues.some((i) => !settled(i) && (i.field === field || (field === "lines" && i.field.startsWith("lines")))) || live.some((i) => i.field === field || (field === "lines" && i.field.startsWith("lines")));
  const dup = issues.some((i) => i.field === "duplicate");
  const noVat = valid && (parsed as Line[]).every((l) => l.vat === 0);
  const showRc = !sale && noVat && !zero && (!!piece.reverseCharge || issues.some((i) => i.field === "reverseCharge") || (!!f.supplierVat.trim() && !/^BE/i.test(f.supplierVat.trim())));
  const proofUrl = k.proof(piece.id);

  const validate = () =>
    start(async () => {
      setErr(null);
      if (!valid) { setErr("Un montant n'est pas un nombre."); return; }
      const payload = { ...f, category: sale ? "Autre" : f.category, notDuplicate: notDup, zeroOk: zero && zeroOk, lines: parsed, reverseCharge: showRc ? rc : "", reverseRate: rcRate };
      const r = await (sale ? validateSaleAction(piece.id, payload) : validatePieceAction(piece.id, payload)).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      if (r.ok) router.refresh();
      else { setErr(r.error); if ("issues" in r && r.issues) setIssues(r.issues); }
    });
  const remove = () => start(async () => { await (sale ? deleteSaleAction(piece.id) : deleteExpense(piece.id)); router.refresh(); });

  // Une question réglée par la correction en cours disparaît tout de suite, sans attendre « Valider ».
  const settled = (i: Issue) => (/^Le total est de 0 €/.test(i.message) && (zeroOk || !!t?.amount)) || (/^Le n° de TVA « .* » n'est pas valide/.test(i.message) && vatNumberOk(f.supplierVat));
  const shown = [...issues.filter((i) => !settled(i) && (i.field !== "duplicate" || !notDup) && (i.field !== "reverseCharge" || !rc)), ...live.filter((l) => !issues.some((i) => !settled(i) && (i.message === l.message || (/^Le total est de 0 €/.test(i.message) && /^Le total est de 0 €/.test(l.message)))))];
  return (
    <div className="grid gap-5 p-5 lg:grid-cols-[220px_minmax(0,1fr)]">
      <div className="space-y-2">
        {piece.hasProof && piece.proofType?.startsWith("image/") ? (
          <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={proofUrl} alt="Pièce d'origine (ouvrir en grand)" className="max-h-72 w-full object-contain bg-surface-muted" />
          </a>
        ) : piece.hasProof ? (
          <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium hover:bg-surface-muted"><FileText className="size-4" aria-hidden="true" />Voir la pièce d&apos;origine</a>
        ) : null}
        <Badge tone={piece.source === "peppol" || piece.source === "stripe" ? "accent" : "neutral"}>{piece.source === "peppol" ? "Reçue par Peppol" : piece.source === "stripe" ? "Vente Stripe" : "Photo / PDF"}</Badge>
        {piece.credit ? <Badge tone="warning">Note de crédit</Badge> : null}
      </div>
      <div className="space-y-4">
        {shown.length ? (
          <ul className="space-y-1.5 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning" role="status">
            {shown.map((i, k) => <li key={k} className="flex gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{i.message}</span></li>)}
          </ul>
        ) : (
          <p className="flex items-center gap-2 text-sm text-success"><CircleCheck className="size-4" aria-hidden="true" />Tous les contrôles sont bons : vérifiez d&apos;un coup d&apos;œil avec la pièce, puis validez.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={k.party} htmlFor={`s-${piece.id}`}><Input id={`s-${piece.id}`} value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} aria-invalid={has("supplier") || undefined} className={cn(has("supplier") && "border-warning")} disabled={!canManage} /></Field>
          <Field label={k.partyVat} htmlFor={`v-${piece.id}`}><Input id={`v-${piece.id}`} value={f.supplierVat} onChange={(e) => setF({ ...f, supplierVat: e.target.value })} aria-invalid={has("supplierVat") || undefined} className={cn(has("supplierVat") && "border-warning")} placeholder="BE0…" disabled={!canManage} /></Field>
          <Field label="N° de la facture" htmlFor={`n-${piece.id}`}><Input id={`n-${piece.id}`} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} aria-invalid={has("number") || undefined} className={cn(has("number") && "border-warning")} disabled={!canManage} /></Field>
          <Field label="Date" htmlFor={`d-${piece.id}`}><Input id={`d-${piece.id}`} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-invalid={has("date") || undefined} className={cn(has("date") && "border-warning")} disabled={!canManage} /></Field>
          {!sale ? (<>
          <Field label="Catégorie" htmlFor={`c-${piece.id}`} hint={f.category && vatShare(f.category) < 1 ? (vatShare(f.category) === 0 ? "TVA non déductible pour cette catégorie (loi belge)." : "TVA déductible à 50 % au plus (véhicule).") : undefined}>
            <Select id={`c-${piece.id}`} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-invalid={has("category") || undefined} className={cn(has("category") && "border-warning")} disabled={!canManage}>
              <option value="">Choisir…</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Note (facultatif)" htmlFor={`o-${piece.id}`}><Input id={`o-${piece.id}`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={300} disabled={!canManage} /></Field>
          </>) : null}
        </div>
        <fieldset className={cn("rounded-lg border p-3", has("lines") || has("total") ? "border-warning" : "border-border")}>
          <legend className="px-1 text-sm font-medium">Montants par taux de TVA</legend>
          <p className="mb-3 text-sm text-muted">Remplissez une case, les autres se calculent.</p>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[88px_1fr_1fr_1fr_40px]">
                <Field label={i ? "" : "Taux"} htmlFor={`r-${piece.id}-${i}`}><Select id={`r-${piece.id}-${i}`} value={l.rate} onChange={(e) => fill(i, "rate", e.target.value)} aria-label="Taux" disabled={!canManage}>{BE_RATES.map((r) => <option key={r} value={r}>{r} %</option>)}</Select></Field>
                <Field label={i ? "" : "Hors TVA (€)"} htmlFor={`b-${piece.id}-${i}`}><Input id={`b-${piece.id}-${i}`} inputMode="decimal" value={l.base} onChange={(e) => fill(i, "base", e.target.value)} onFocus={(e) => e.target.select()} aria-label="Hors TVA (€)" className="tabular-nums" disabled={!canManage} /></Field>
                <Field label={i ? "" : "TVA (€)"} htmlFor={`t-${piece.id}-${i}`}><Input id={`t-${piece.id}-${i}`} inputMode="decimal" value={l.vat} onChange={(e) => fill(i, "vat", e.target.value)} onFocus={(e) => e.target.select()} aria-label="TVA (€)" className="tabular-nums" disabled={!canManage} /></Field>
                <Field label={i ? "" : "TVAC (€)"} htmlFor={`g-${piece.id}-${i}`}><Input id={`g-${piece.id}-${i}`} inputMode="decimal" value={l.ttc} onChange={(e) => fill(i, "ttc", e.target.value)} onFocus={(e) => e.target.select()} aria-label="TVAC (€)" className="tabular-nums" disabled={!canManage} /></Field>
                {canManage && lines.length > 1 ? <button type="button" onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label="Retirer cette ligne" className="inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger"><Trash2 className="size-4" aria-hidden="true" /></button> : <span className="hidden sm:block" />}
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            {canManage && lines.length < 4 ? <Button variant="ghost" size="sm" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setLines([...lines, lineDraft({ rate: 6, base: 0, vat: 0 })])}>Ajouter un taux</Button> : <span />}
            <span className="font-medium tabular-nums">Total TVA comprise : {t ? eur(t.amount) : "—"}{piece.credit ? " (à déduire)" : ""}</span>
          </div>
        </fieldset>
        {showRc ? (
          <div className={cn("grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_120px]", !rc ? "border-warning" : "border-border")}>
            <Field label="Pourquoi pas de TVA sur cette facture ?" htmlFor={`rc-${piece.id}`} hint={rc === "eu" || rc === "eu_goods" || rc === "non_eu" ? `TVA belge à déclarer : ${t ? eur(Math.round((t.amount * rcRate) / 100)) : "—"} (et récupérable si vous êtes assujetti).` : undefined}>
              <Select id={`rc-${piece.id}`} value={rc} onChange={(e) => setRc(e.target.value)} disabled={!canManage}>
                <option value="">Choisir…</option>
                <option value="eu">Service d&apos;une entreprise de l&apos;UE (autoliquidation)</option>
                <option value="eu_goods">Biens achetés à une entreprise de l&apos;UE (acquisition intracommunautaire)</option>
                <option value="non_eu">Service d&apos;une entreprise hors UE (autoliquidation)</option>
                <option value="none">Pas de TVA, c&apos;est normal (exonéré, hors champ…)</option>
              </Select>
            </Field>
            {rc === "eu" || rc === "eu_goods" || rc === "non_eu" ? (
              <Field label="Taux belge" htmlFor={`rr-${piece.id}`}>
                <Select id={`rr-${piece.id}`} value={rcRate} onChange={(e) => setRcRate(Number(e.target.value))} disabled={!canManage}>{[21, 12, 6].map((r) => <option key={r} value={r}>{r} %</option>)}</Select>
              </Field>
            ) : null}
          </div>
        ) : null}
        {zero ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} disabled={!canManage} />La pièce est vraiment à 0 € (essai, code promo, crédit…)</label> : null}
        {dup ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={notDup} onChange={(e) => setNotDup(e.target.checked)} disabled={!canManage} />Ce n&apos;est pas un doublon</label> : null}
        {err ? <p className="text-sm text-danger" role="alert">{err}</p> : null}
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={validate} loading={pending} disabled={!valid} icon={<CircleCheck className="size-4" aria-hidden="true" />}>Valider</Button>
            <Button variant="ghost" onClick={remove} disabled={pending} icon={<Trash2 className="size-4" aria-hidden="true" />}>Supprimer</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
