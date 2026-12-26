"use client";

import { useRef, useState, useTransition, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, GripVertical, Phone, Plus, Settings2, Trash2, UserPlus } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { addGoal, countCall, countClient, orderGoals, removeGoal, saveGoalSettings } from "@/server/actions/call-goals";
import type { CallGoalsData } from "@/server/call-goals";

const mid = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
const euros = (c: number, l: string) => new Intl.NumberFormat(l === "en" ? "en-GB" : "fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);

/** « Encore 89 appels et Basic-Fit est payé » : le compteur baisse à chaque appel noté, un objectif après l'autre. */
export function CallGoals({ data }: { data: CallGoalsData }) {
  const t = useT();
  const router = useRouter();
  const { settings } = data;
  // Ordre choisi en glissant, affiché tout de suite ; il s'efface quand le serveur renvoie le même.
  const [order, setOrder] = useState<string[] | null>(null);
  const saved = data.goals.map((g) => g.id).join();
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) { setSeen(saved); setOrder(null); }
  const goals = order ? order.flatMap((id) => data.goals.find((g) => g.id === id) ?? []) : data.goals;
  const [edit, setEdit] = useState(!goals.length);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [net, setNet] = useState(String(settings.netCents / 100));
  const [per, setPer] = useState(String(settings.callsPerClient));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, then?: () => void) => start(async () => {
    setError(null);
    const r = await fn().catch(() => ({ ok: false, error: "Pas de connexion. Réessayez." }));
    if (!r.ok) return setError(r.error ?? "Action impossible.");
    then?.(); router.refresh();
  });
  const num = (v: string) => Number(v.replace(",", "."));
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<string | null>(null);
  // Un objectif déjà payé garde sa place : on range seulement ceux qui restent.
  const paid = goals.filter((g) => g.state === "done").length;
  const movable = goals.length - paid > 1;
  const place = (id: string, to: number) => {
    const ids = goals.map((g) => g.id), from = ids.indexOf(id), at = Math.min(ids.length - 1, Math.max(paid, to));
    if (from < 0 || from === at) return null;
    ids.splice(at, 0, ...ids.splice(from, 1));
    setOrder(ids);
    return ids;
  };
  const save = (ids: string[]) => { if (ids.join() !== saved) run(async () => { const r = await orderGoals(ids); if (!r.ok) setOrder(null); return r; }); };
  const move = (e: PointerEvent) => {
    if (!drag || !list.current) return;
    const rows = [...list.current.children] as HTMLElement[], cur = goals.findIndex((g) => g.id === drag);
    // La ligne passe devant une voisine quand le doigt dépasse son milieu.
    let to = cur;
    while (to > 0 && e.clientY < mid(rows[to - 1]!)) to--;
    while (to < rows.length - 1 && e.clientY > mid(rows[to + 1]!)) to++;
    if (to !== cur) place(drag, to);
  };
  const drop = () => { if (!drag) return; setDrag(null); save(goals.map((g) => g.id)); };
  const now = data.goals.find((g) => g.state === "now");
  const missing = now ? now.clients - now.clientsDone : 0;

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <h2 className="text-lg font-semibold">{t("Mes objectifs")}</h2>
        {goals.length ? <Button variant="ghost" icon={<Settings2 className="size-5" aria-hidden="true" />} aria-expanded={edit} onClick={() => setEdit(!edit)}>{t(edit ? "Terminé" : "Modifier")}</Button> : null}
      </div>

      {now ? (
        <div className="px-5 pt-3">
          <p className="text-base text-muted">{t("En ce moment : {nom}, {prix} par mois", { nom: now.name, prix: euros(now.amountCents, t.locale) })}</p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3" aria-live="polite">
            <span className="text-5xl font-bold tracking-tight tabular-nums">{now.callsLeft}</span>
            <span className="text-lg font-semibold">{t(now.callsLeft === 1 ? "appel à passer" : "appels à passer")}</span>
          </p>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={now.name} aria-valuemin={0} aria-valuemax={now.calls} aria-valuenow={now.calls - now.callsLeft}><div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.max(2, ((now.calls - now.callsLeft) / now.calls) * 100)}%` }} /></div>
          <p className="mt-2 text-base text-muted">
            {now.callsLeft ? t("{n} sur {total} clients trouvés", { n: now.clientsDone, total: now.clients }) : t(missing === 1 ? "Les appels prévus sont faits. Il manque encore 1 client : continuez !" : "Les appels prévus sont faits. Il manque encore {n} clients : continuez !", { n: missing })}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button disabled={pending} className="h-12 px-5 text-base max-sm:grow" icon={<Phone className="size-5" aria-hidden="true" />} onClick={() => run(() => countCall(1))}>{t("J'ai passé un appel")}</Button>
            <Button disabled={pending} variant="secondary" className="h-12 px-5 text-base max-sm:grow" icon={<UserPlus className="size-5" aria-hidden="true" />} onClick={() => run(() => countClient(1))}>{t("Un client a dit oui")}</Button>
          </div>
          <p className="mt-3 text-sm text-muted">{t("Les appels lancés depuis votre liste sont comptés automatiquement.")}</p>
          {data.extraCalls || data.clients ? (
            <div className="mt-1 flex flex-wrap gap-x-6">
              {data.extraCalls ? <button type="button" disabled={pending} onClick={() => run(() => countCall(-1))} className="inline-flex min-h-11 items-center text-base font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent">{t("Retirer un appel")}</button> : null}
              {data.clients ? <button type="button" disabled={pending} onClick={() => run(() => countClient(-1))} className="inline-flex min-h-11 items-center text-base font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent">{t("Retirer un client")}</button> : null}
            </div>
          ) : null}
        </div>
      ) : goals.length ? <p className="px-5 pt-3 text-base font-semibold text-success">{t("Tous vos objectifs sont payés. Ajoutez le prochain !")}</p> : <p className="px-5 pt-2 text-base text-muted">{t("Que financeront vos prochains clients ? Ajoutez une dépense mensuelle : nous calculons le nombre d'appels nécessaires.")}</p>}

      {error ? <p role="alert" className="px-5 pt-3 text-base text-danger">{t(error)}</p> : null}

      {goals.length ? (
        <details key={String(edit)} open={edit || !now} className="group mt-5 border-t border-border">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-base font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">{t("Tous mes objectifs")} ({goals.length})<ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
        {movable ? <p className="px-5 pb-4 text-base text-muted">{t("Glissez un objectif pour changer l'ordre. Le premier est financé d'abord.")}</p> : null}
        <ul ref={list} className="[overflow-anchor:none] divide-y divide-border border-t border-border">
          {goals.map((g, i) => (
            <li key={g.id} className={cn("flex min-h-16 items-center gap-4 px-5 py-3 transition-colors duration-150", drag === g.id && "bg-surface-muted")}>
              <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", g.state === "done" ? "border-success bg-success text-surface" : g.state === "now" ? "border-accent" : "border-border-strong")}>{g.state === "done" ? <Check className="size-4" aria-hidden="true" /> : null}</span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-base font-semibold break-words", g.state === "done" && "text-muted line-through")}>{g.name}</span>
                <span className="block text-sm text-muted">{t("{prix} par mois", { prix: euros(g.amountCents, t.locale) })}</span>
                <span className="block text-sm text-muted">{t(g.clients === 1 ? "1 client" : "{n} clients", { n: g.clients })}</span>
              </span>
              {edit ? <button type="button" disabled={pending} aria-label={t("Supprimer {nom}", { nom: g.name })} onClick={() => run(() => removeGoal(g.id))} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-5" aria-hidden="true" /></button>
                : <span className="shrink-0 text-right text-base font-semibold tabular-nums">{g.state === "done" ? t("Payé") : t("{n} appels", { n: g.callsLeft })}</span>}
              {g.state !== "done" && movable ? (
                <button type="button" aria-label={t("Déplacer {nom} : flèches haut et bas", { nom: g.name })} title={t("Glisser pour changer l'ordre")}
                  onPointerDown={(e) => { if (pending || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(g.id); }} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => { setDrag(null); setOrder(null); }}
                  onKeyDown={(e) => { const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (!by || pending) return; e.preventDefault(); const ids = place(g.id, i + by); if (ids) save(ids); }}
                  className="-mr-3 flex size-12 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent"><GripVertical className="size-6" aria-hidden="true" /></button>
              ) : null}
            </li>
          ))}
        </ul>
        </details>
      ) : null}

      {edit ? (
        <div className="space-y-6 border-t border-border p-5 first:border-0">
          <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]" onSubmit={(e) => { e.preventDefault(); run(() => addGoal({ name, euros: num(amount) || 0 }), () => { setName(""); setAmount(""); }); }}>
            <Field label={t("Objectif")} htmlFor="goal-name"><Input id="goal-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t("Ex. : salle de sport")} /></Field>
            <Field label={t("Prix par mois (€)")} htmlFor="goal-amount"><Input id="goal-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="35" /></Field>
            <Button type="submit" loading={pending} icon={<Plus className="size-4" aria-hidden="true" />}>{t("Ajouter")}</Button>
          </form>
          <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); run(() => saveGoalSettings({ net: num(net) || 0, perClient: Math.round(num(per)) || 0 })); }}>
            <Field label={t("Il me reste par client et par mois (€)")} htmlFor="goal-net"><Input id="goal-net" inputMode="decimal" value={net} onChange={(e) => setNet(e.target.value)} /></Field>
            <Field label={t("Appels pour trouver 1 client")} htmlFor="goal-per"><Input id="goal-per" inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} /></Field>
            <Button type="submit" variant="secondary" loading={pending}>{t("Recalculer")}</Button>
          </form>
          <p className="text-sm text-muted">{t("Comptez ce qui vous reste après TVA, cotisations et impôts. Ces objectifs sont personnels : votre équipe ne les voit pas.")}</p>
        </div>
      ) : null}
    </Card>
  );
}
