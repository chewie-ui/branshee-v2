"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Landmark, Loader2, Lock, Paperclip, Pencil, RefreshCw, Trash2, Undo2, Upload } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { BankKind } from "@/lib/bank";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { acceptSure, bankChoices, connectBank, proposeWithAi, removeAccount, sortLine, syncBanks, undoLine } from "@/server/actions/bank";
import type { Line } from "@/server/bank/ledger";

type Account = { id: string; name: string; last4: string | null; currency: string; balanceCents: number | null; synced: string | null; live: boolean; expired: boolean; soon: boolean };
type Msg = { ok: boolean; text: string } | null;

const money = (c: number, cur = "EUR") => new Intl.NumberFormat("fr-BE", { style: "currency", currency: cur }).format(c / 100);
const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
const FAILED = { ok: false as const, error: "Connexion perdue : réessayez." };

const label = (kind: BankKind, out: boolean) => (kind === "expense" ? (out ? "Dépense professionnelle" : "Remboursement") : kind === "transfer" ? "Transfert" : kind === "private" ? "Privé" : kind === "tax" ? "Impôt ou TVA" : "Client");
const choices = (out: boolean): BankKind[] => (out ? ["expense", "private", "transfer", "tax"] : ["income", "transfer", "private", "expense"]);
const HELP: Record<string, string> = {
  transfer: "Entre vos comptes : ni une recette, ni une dépense.",
  private: "Ne compte pas dans votre comptabilité.",
  tax: "Impôt, TVA ou amende : payé, mais pas déductible.",
  income: "Un client a payé. La recette, elle, vient de votre facture ou de vos ventes.",
};
const BACK: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Banque connectée. Vos mouvements des 90 derniers jours sont disponibles." },
  attente: { ok: true, text: "Banque connectée. Vos mouvements sont en cours d'importation : actualisez la page dans quelques minutes." },
  vide: { ok: false, text: "Votre banque n'a partagé aucun compte. Recommencez et cochez le compte à partager." },
  limite: { ok: false, text: "La connexion fonctionne, mais ce compte n'est pas relié à votre application Enable Banking. Tant que le contrat n'est pas signé, seuls les comptes reliés là-bas s'affichent." },
  annule: { ok: false, text: "Connexion annulée. Rien n'a été partagé." },
  erreur: { ok: false, text: "La connexion à la banque n'a pas abouti. Recommencez depuis cette page." },
};

export function BankBoard({ tab, todo, lines, aiPending, canConnect, back, accounts }: { tab: "todo" | "done"; todo: number; lines: Line[]; aiPending: number; canConnect: boolean; back: string | null; accounts: Account[] }) {
  const t = useT();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<Msg>(back ? BACK[back] ?? null : null);
  const [connect, setConnect] = useState(false);
  const [reading, setReading] = useState(false);
  const [remove, setRemove] = useState<Account | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ai, setAi] = useState<"idle" | "run" | string>(aiPending ? "run" : "idle");
  const asked = useRef(-1);

  // L'IA range automatiquement ce que les règles n'ont pas reconnu. Une question par lot : jamais deux fois le même.
  useEffect(() => {
    if (!aiPending || asked.current === aiPending) return;
    asked.current = aiPending;
    let alive = true;
    void proposeWithAi().catch(() => FAILED).then((r) => {
      if (!alive) return;
      setAi(r.ok ? "idle" : r.error);
      router.refresh();
    });
    return () => { alive = false; };
  }, [aiPending, router]);

  const run = (id: string, fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) => {
    setBusy(id);
    setMsg(null);
    start(async () => {
      const r = await fn().catch(() => FAILED);
      setBusy(null);
      if (!r.ok) setMsg({ ok: false, text: r.error });
      else if (r.message) setMsg({ ok: true, text: r.message });
      router.refresh();
    });
  };
  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setReading(files.some((f) => /\.pdf$/i.test(f.name)));
    run("import", async () => {
      // Un fichier à la fois : une erreur sur l'un n'empêche pas les autres.
      const done: { name: string; ok: boolean; text: string }[] = [];
      for (const f of files) {
        const fd = new FormData();
        fd.set("file", f);
        const r = await fetch("/api/banque/releve", { method: "POST", body: fd }).then((x) => x.json() as Promise<{ ok: true; message: string } | { ok: false; error: string }>).catch(() => FAILED);
        done.push({ name: f.name, ok: r.ok, text: t(r.ok ? r.message : r.error) });
      }
      const text = done.length === 1 ? done[0]!.text : done.map((d) => `${d.name} : ${d.text}`).join("\n");
      return done.every((d) => d.ok) ? { ok: true, message: text } : { ok: false, error: text };
    });
  };
  const sure = lines.filter((l) => l.suggestion?.sure).length;
  const empty = !accounts.length;
  const actions = (
    <>
      <input ref={file} type="file" accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain" multiple className="sr-only" tabIndex={-1} aria-label={t("Extrait de compte (PDF ou CSV)")} onChange={upload} />
      {canConnect ? <Button variant={empty ? "primary" : "secondary"} icon={<Landmark className="size-4" aria-hidden="true" />} onClick={() => setConnect(true)}>{t(empty ? "Connecter ma banque" : "Ajouter une banque")}</Button> : null}
      <Button variant={canConnect || !empty ? "secondary" : "primary"} loading={busy === "import"} disabled={pending} icon={<Upload className="size-4" aria-hidden="true" />} onClick={() => file.current?.click()}>{t("Importer un relevé")}</Button>
    </>
  );

  return (
    <div className="space-y-4">
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm whitespace-pre-line", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      {busy === "import" && reading ? <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Lecture du PDF : jusqu'à une ou deux minutes. Gardez cette page ouverte.")}</p> : null}

      {empty ? (
        <Card>
          <EmptyState icon={<Landmark />} title="Vos mouvements bancaires, classés avec vous" description={canConnect ? "Connectez votre compte : chaque paiement apparaît ici avec une proposition de classement. Il ne vous reste qu'à valider." : "Ajoutez vos extraits de compte, en PDF ou en CSV : chaque paiement reçoit une proposition, il vous reste à valider."} action={<div className="flex flex-wrap justify-center gap-2">{actions}</div>} />
          <p className="flex items-start justify-center gap-2 border-t border-border px-5 py-4 text-sm text-muted"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("Lecture seule : Skydev ne peut faire aucun paiement, et ne voit jamais vos codes.")}</p>
        </Card>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((a) => (
              <li key={a.id} className={cn("flex items-start gap-3 rounded-xl border bg-surface p-4", a.expired ? "border-warning/40" : "border-border")}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t(a.name)}{a.last4 ? <span className="text-muted"> ···· {a.last4}</span> : null}</p>
                  {a.balanceCents !== null ? <p className="mt-0.5 text-xl font-semibold tabular-nums">{money(a.balanceCents, a.currency)}</p> : null}
                  <p className="mt-0.5 text-xs text-muted">{a.expired ? t("Accès terminé : à renouveler") : a.live ? (a.synced ? `${t("Relevé le")} ${a.synced}` : t("Première relève en cours")) : t("Alimenté par vos relevés")}</p>
                  {canConnect && (a.expired || a.soon) ? <button type="button" onClick={() => setConnect(true)} className="mt-1 text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">{t("Renouveler l'accès")}</button> : null}
                </div>
                <button type="button" onClick={() => setRemove(a)} aria-label={`${t("Retirer le compte")} ${a.name}`} className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-4" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label={t("Affichage")}>
              {([["todo", "/app/banque", `${t("À trier")} (${todo})`], ["done", "/app/banque?voir=ranges", t("Rangés")]] as const).map(([k, href, text]) => (
                <Link key={k} href={href} aria-current={k === tab ? "page" : undefined} className={cn("h-8 rounded-md px-3 text-sm leading-8 font-medium", k === tab ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{text}</Link>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              {accounts.some((a) => a.live) ? <Button variant="secondary" loading={busy === "sync"} disabled={pending} icon={<RefreshCw className="size-4" aria-hidden="true" />} onClick={() => run("sync", syncBanks)}>{t("Actualiser")}</Button> : null}
              {actions}
            </div>
          </div>

          {tab === "todo" && ai === "run" && aiPending ? <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("L'IA prépare des propositions…")}</p> : null}
          {tab === "todo" && ai !== "run" && ai !== "idle" ? <p className="text-sm text-muted">{t(ai)}</p> : null}
          {tab === "todo" && sure ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
              <p className="min-w-0 flex-1 text-sm">{sure === 1 ? t("1 proposition est fiable : elle peut être validée immédiatement.") : `${sure} ${t("propositions sont fiables : elles peuvent être validées en une seule fois.")}`}</p>
              <Button loading={busy === "sure"} disabled={pending} icon={<Check className="size-4" aria-hidden="true" />} onClick={() => run("sure", acceptSure)}>{t("Tout valider")}</Button>
            </div>
          ) : null}

          <Card className="overflow-hidden">
            {lines.length ? (
              <ul className="divide-y divide-border">
                {lines.map((l) => tab === "todo"
                  ? <TodoRow key={l.id} l={l} many={accounts.length > 1} busy={busy === l.id} disabled={pending} onSort={(c) => run(l.id, () => sortLine(l.id, c))} />
                  : <DoneRow key={l.id} l={l} busy={busy === l.id} disabled={pending} onUndo={() => run(l.id, () => undoLine(l.id))} />)}
              </ul>
            ) : tab === "todo"
              ? <EmptyState icon={<Check />} title="Tout est classé" description="Les prochains mouvements apparaîtront ici avec une proposition." />
              : <EmptyState icon={<Landmark />} title="Aucun mouvement classé pour l'instant" description="Validez une proposition dans « À trier » : elle arrivera ici." />}
          </Card>
          {tab === "todo" && todo > lines.length ? <p className="text-sm text-muted">{t("Les plus récents d'abord : les suivants s'affichent au fur et à mesure de votre classement.")}</p> : null}
        </>
      )}

      {connect ? <ConnectDialog onClose={() => setConnect(false)} /> : null}
      {remove ? <ConfirmDialog open title={t("Retirer ce compte ?")} confirmLabel={t("Retirer")} danger onCancel={() => setRemove(null)} onConfirm={() => { const a = remove; setRemove(null); run(a.id, () => removeAccount(a.id)); }}>{t("Ses mouvements disparaissent de cette page. Vos dépenses et factures déjà classées restent dans votre comptabilité.")}</ConfirmDialog> : null}
    </div>
  );
}

function Head({ l, account }: { l: Line; account?: boolean }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0 text-sm text-muted tabular-nums">{fdate(l.day)}</span>
      <span className="min-w-0 flex-1 font-medium break-words">{l.name}{account ? <span className="ml-2 text-xs font-normal text-muted">{l.account}</span> : null}</span>
      <span className={cn("shrink-0 text-right font-medium tabular-nums", l.amountCents > 0 && "text-success")}>{l.amountCents > 0 ? "+" : ""}{money(l.amountCents, l.currency)}</span>
    </div>
  );
}

type Choice = Parameters<typeof sortLine>[1];

function TodoRow({ l, many, busy, disabled, onSort }: { l: Line; many: boolean; busy: boolean; disabled: boolean; onSort: (c: Choice) => void }) {
  const t = useT();
  const s = l.suggestion;
  const out = l.amountCents < 0;
  const [edit, setEdit] = useState(false);
  const [kind, setKind] = useState<BankKind | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<string | null>(null);
  const k = kind ?? s?.kind ?? null;
  const cat = category ?? s?.category ?? "";
  const open = edit || !s;
  return (
    <li className="space-y-3 px-4 py-4 sm:px-5">
      <Head l={l} account={many} />
      {!open && s ? (
        <div className="flex flex-wrap items-center gap-2 sm:pl-17">
          <p className="min-w-0 flex-1 basis-56 text-sm">
            <span className="font-medium">{t(label(s.kind, out))}{s.category ? ` · ${t(s.category)}` : ""}</span>
            {s.why ? <span className="block text-muted">{s.by === "ai" ? `${t("IA :")} ` : ""}{t(s.why)}</span> : null}
          </p>
          <Button size="sm" className="h-10 sm:h-8" loading={busy} disabled={disabled} icon={<Check className="size-4" aria-hidden="true" />} onClick={() => onSort({ kind: s.kind, category: s.category as Choice["category"], supplier: s.supplier, expenseId: s.expenseId, documentId: s.documentId })}>{t("Valider")}</Button>
          <Button size="sm" className="h-10 sm:h-8" variant="secondary" disabled={disabled} icon={<Pencil className="size-4" aria-hidden="true" />} onClick={() => setEdit(true)}>{t("Changer")}</Button>
        </div>
      ) : (
        <div className="space-y-3 sm:pl-17">
          {l.note && l.note !== l.name ? <p className="text-sm break-words text-muted">{l.note}</p> : null}
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("Type de mouvement")}>
            {choices(out).map((c) => <button key={c} type="button" aria-pressed={k === c} disabled={disabled} onClick={() => { setKind(c); if (c !== "expense" && !edit) onSort({ kind: c }); }} className={cn("h-10 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50", k === c ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border-strong bg-surface hover:bg-surface-muted")}>{t(label(c, out))}</button>)}
          </div>
          {k && HELP[k] ? <p className="text-sm text-muted">{t(HELP[k]!)}</p> : null}
          {k === "expense" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Catégorie" htmlFor={`cat-${l.id}`}><Select id={`cat-${l.id}`} value={cat} onChange={(e) => setCategory(e.target.value)}><option value="">{t("Choisir…")}</option>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
              <Field label="Fournisseur" htmlFor={`sup-${l.id}`}><Input id={`sup-${l.id}`} maxLength={120} value={supplier ?? s?.supplier ?? l.name} onChange={(e) => setSupplier(e.target.value)} /></Field>
            </div>
          ) : null}
          {k === "expense" || edit ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="h-10 sm:h-8" loading={busy} disabled={disabled || !k || (k === "expense" && !cat)} onClick={() => k && onSort(k === "expense" ? { kind: k, category: cat as Choice["category"], supplier: supplier ?? s?.supplier ?? l.name } : { kind: k, documentId: k === s?.kind ? s.documentId : undefined })}>{t("Ranger")}</Button>
              {edit ? <Button size="sm" className="h-10 sm:h-8" variant="ghost" disabled={disabled} onClick={() => { setEdit(false); setKind(null); setCategory(null); setSupplier(null); }}>{t("Annuler")}</Button> : null}
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

function DoneRow({ l, busy, disabled, onUndo }: { l: Line; busy: boolean; disabled: boolean; onUndo: () => void }) {
  const t = useT();
  return (
    <li className="space-y-2 px-4 py-4 sm:px-5">
      <Head l={l} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:pl-17">
        <span className="text-muted">{l.kind ? t(label(l.kind, l.amountCents < 0)) : ""}{l.category ? ` · ${t(l.category)}` : ""}</span>
        {l.kind === "expense" && l.expenseId && l.amountCents < 0 ? (l.hasProof
          ? <span className="inline-flex items-center gap-1 text-muted"><Paperclip className="size-4" aria-hidden="true" />{t("Justificatif joint")}</span>
          : <Link href={`/app/depenses?annee=${l.expenseYear}&ouvrir=${l.expenseId}`} className="inline-flex min-h-10 items-center gap-1 font-medium text-accent hover:underline"><Paperclip className="size-4" aria-hidden="true" />{t("Ajouter le justificatif")}</Link>) : null}
        <button type="button" onClick={onUndo} disabled={disabled} className="ml-auto inline-flex min-h-10 items-center gap-1 text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Undo2 className="size-4" aria-hidden="true" />}{t("Annuler")}</button>
      </div>
    </li>
  );
}

function ConnectDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [psu, setPsu] = useState<"business" | "personal">("business");
  const [lists, setLists] = useState<Partial<Record<"business" | "personal", { name: string }[]>>>({});
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [going, setGoing] = useState<string | null>(null);
  const banks = lists[psu];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    if (banks) return;
    let alive = true;
    void bankChoices(psu).catch(() => FAILED).then((r) => { if (!alive) return; if (r.ok) setLists((x) => ({ ...x, [psu]: r.banks })); else setError(r.error); });
    return () => { alive = false; };
  }, [psu, banks]);
  const shown = (banks ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()));
  const go = async (bank: string) => {
    setGoing(bank);
    setError(null);
    const r = await connectBank({ bank, psu }).catch(() => FAILED);
    if (r.ok) window.location.assign(r.url);
    else { setGoing(null); setError(r.error); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="bank-title" className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl bg-surface p-5 sm:rounded-2xl">
        <h2 id="bank-title" className="text-lg font-semibold">{t("Choisissez votre banque")}</h2>
        <p className="mt-1 text-sm text-muted">{t("Vous vous identifiez sur le site de votre banque. Lecture seule, à renouveler tous les 180 jours au plus.")}</p>
        <div className="mt-4 grid shrink-0 grid-cols-2 rounded-lg bg-surface-muted p-1" role="group" aria-label={t("Type de compte")}>
          {([["business", "Compte pro"], ["personal", "Compte perso"]] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={psu === k} onClick={() => { setPsu(k); setError(null); }} className={cn("h-10 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent", psu === k ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{t(text)}</button>)}
        </div>
        <Input autoFocus className="mt-3 h-12 shrink-0 text-base" placeholder={t("Rechercher une banque")} aria-label={t("Rechercher une banque")} value={q} onChange={(e) => setQ(e.target.value)} />
        {error ? <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
        <ul className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {!banks && !error ? <li className="flex items-center gap-2 py-3 text-sm text-muted"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Chargement des banques…")}</li> : null}
          {banks && !shown.length ? <li className="py-3 text-sm text-muted">{t("Aucune banque à ce nom. Essayez l'autre type de compte, ou importez un relevé.")}</li> : null}
          {shown.map((b) => <li key={b.name}><button type="button" disabled={!!going} onClick={() => void go(b.name)} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:opacity-50"><Landmark className="size-4 shrink-0 text-muted" aria-hidden="true" /><span className="flex-1">{b.name}</span>{going === b.name ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}</button></li>)}
        </ul>
        <Button variant="secondary" className="mt-3 h-11 shrink-0" onClick={onClose}>{t("Fermer")}</Button>
      </div>
    </div>
  );
}
