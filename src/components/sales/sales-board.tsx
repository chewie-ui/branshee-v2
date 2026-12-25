"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronDown, Handshake, Phone, Plus, Search } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { PickMenu } from "@/components/todos/pick-menu";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { STAGES, dealName, followUpState, isOpen, stageLabel } from "@/lib/sales";
import { moveDeal } from "@/server/actions/sales";
import type { DealView } from "@/server/sales";
import { LostDialog, STAGE_TONE, StageDot, dayText, eur } from "@/components/sales/deal-parts";

/** Clients intéressés : qui relancer aujourd'hui, puis tous les autres. L'étape se change sans ouvrir la fiche. */
export function SalesBoard({ deals: served, team, me, canManage, today }: { deals: DealView[]; team: { id: string; name: string }[]; me: string; canManage: boolean; today: string }) {
  const t = useT();
  const router = useRouter();
  const [deals, apply] = useOptimistic(served, (list: DealView[], op: { id: string; stage: string }) => list.map((d) => (d.id === op.id ? { ...d, stage: op.stage } : d)));
  const [stage, setStage] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState("");
  const [lost, setLost] = useState<DealView | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const list = deals.filter((d) => (!mine || d.ownerMemberId === me) && (!q.trim() || flat(`${d.title} ${d.companyName ?? ""} ${d.contactName ?? ""}`).includes(flat(q.trim()))));
  const open = list.filter((d) => isOpen(d.stage));
  const due = open.filter((d) => ["late", "today"].includes(followUpState(d.nextActionDate, today)));
  const won = list.filter((d) => d.stage === "won" && d.closedAt?.slice(0, 7) === today.slice(0, 7));
  const sum = (l: DealView[]) => l.reduce((a, d) => a + d.valueCents, 0);

  const move = (d: DealView, to: string, reason?: string) => {
    if (to === d.stage) return;
    if (to === "lost" && reason === undefined) return setLost(d);
    setMsg(null);
    start(async () => {
      apply({ id: d.id, stage: to });
      const r = await moveDeal(d.id, to, reason).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." }));
      setLost(null);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Enregistré." } : { ok: false, text: r.error });
      router.refresh();
    });
  };

  const add = canManage ? <ButtonLink href="/app/ventes/nouveau" className="h-12 px-5 text-base" icon={<Plus className="size-5" aria-hidden="true" />}>{t("Ajouter une personne")}</ButtonLink> : null;
  const header = <PageHeader title={t("Clients intéressés")} description={t("Les personnes qui pourraient devenir vos clients. Notez quand les relancer : Skydev vous le rappelle chaque matin.")} action={served.length ? add : undefined} />;

  if (!served.length)
    return (
      <>
        {header}
        <Card className="p-6 sm:p-8">
          <h2 className="text-xl font-semibold">{t("Trouvez de nouveaux clients en trois étapes")}</h2>
          <ol className="mt-6 grid gap-6 lg:grid-cols-3">
            {[
              ["À contacter", "Dressez la liste des personnes à appeler, puis notez le résultat de chaque appel."],
              ["Clients intéressés", "Une personne souhaite un devis ou un rendez-vous ? Elle arrive ici, avec la date de sa relance."],
              ["Client gagné", "Elle accepte votre offre : créez son devis et sa fiche client en un clic."],
            ].map(([title, text], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent-soft-foreground" aria-hidden="true">{i + 1}</span>
                <span><span className="block text-base font-semibold">{t(title!)}</span><span className="mt-1 block text-base text-muted">{t(text!)}</span></span>
              </li>
            ))}
          </ol>
          {canManage ? (
            <div className="mt-8 flex flex-wrap gap-3 max-sm:[&>*]:grow">
              {add}
              <ButtonLink href="/app/ventes/prospection" variant="secondary" className="h-12 px-5 text-base" icon={<Phone className="size-5" aria-hidden="true" />}>{t("Préparer mes appels")}</ButtonLink>
            </div>
          ) : null}
        </Card>
      </>
    );

  const groups = stage
    ? [{ id: stage, title: stageLabel(stage), rows: list.filter((d) => d.stage === stage) }]
    : [
        { id: "due", title: "À relancer maintenant", rows: due },
        { id: "soon", title: "Relance prévue", rows: open.filter((d) => followUpState(d.nextActionDate, today) === "soon") },
        { id: "none", title: "Aucune relance prévue", rows: open.filter((d) => !d.nextActionDate) },
      ];
  const chip = (on: boolean) => cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  const options = STAGES.map((s) => ({ id: s.id, label: t(s.label), lead: <StageDot stage={s.id} /> }));

  return (
    <div className="space-y-4">
      {header}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>*:last-child]:col-span-2">
        {([
          ["À relancer maintenant", String(due.length), due.length > 0],
          ["Montant en cours", eur(sum(open)), false],
          ["Gagné ce mois-ci", eur(sum(won)), false],
        ] as const).map(([label, value, alert]) => (
          <Card key={label} className="flex flex-col-reverse justify-end p-5"><dd className={cn("mt-1 text-3xl font-bold tracking-tight tabular-nums", alert && "text-danger")}>{value}</dd><dt className="text-base text-muted">{t(label)}</dt></Card>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!stage} onClick={() => setStage(null)} className={chip(!stage)}>{t("En cours")} <span className="tabular-nums opacity-70">{open.length}</span></button>
        {STAGES.map((s) => { const n = list.filter((d) => d.stage === s.id).length; return n || stage === s.id ? <button key={s.id} type="button" aria-pressed={stage === s.id} onClick={() => setStage(stage === s.id ? null : s.id)} className={chip(stage === s.id)}><StageDot stage={s.id} />{t(s.label)} <span className="tabular-nums opacity-70">{n}</span></button> : null; })}
        {team.length > 1 ? <button type="button" aria-pressed={mine} onClick={() => setMine(!mine)} className={chip(mine)}>{t("Seulement les miens")}</button> : null}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Rechercher un nom")} aria-label={t("Rechercher un nom")} className="h-11 pl-9" />
        </div>
      </div>
      {msg ? <p className={cn("rounded-2xl px-5 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {groups.some((g) => g.rows.length) ? groups.filter((g) => g.rows.length).map((g) => (
        <Card key={g.id}>
          <h2 className={cn("px-5 pt-5 pb-2 text-lg font-semibold", g.id === "due" && "text-danger")}>{t(g.title)}</h2>
          <ul className="divide-y divide-border">
            {g.rows.map((d) => {
              const f = followUpState(d.nextActionDate, today), name = dealName(d);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <Link href={`/app/ventes/${d.id}`} className="-mx-2 flex min-h-14 min-w-0 flex-1 basis-60 items-center gap-4 rounded-xl px-2 py-1 transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold break-words">{name}</span>
                      {d.title !== name ? <span className="block text-base break-words text-muted">{d.title}</span> : null}
                      {isOpen(d.stage) && d.nextActionDate ? <span className={cn("mt-0.5 flex items-start gap-1.5 text-sm break-words", f === "late" ? "text-danger" : f === "today" ? "text-warning" : "text-muted")}><CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{f === "today" ? t("Aujourd'hui") : dayText(d.nextActionDate, t.locale)}{d.nextAction ? ` : ${d.nextAction}` : ""}</span></span> : null}
                      {d.stage === "lost" && d.lostReason ? <span className="block text-sm text-muted">{d.lostReason}</span> : null}
                    </span>
                    {d.valueCents ? <span className="shrink-0 text-lg font-bold tabular-nums">{eur(d.valueCents)}</span> : null}
                  </Link>
                  {canManage ? (
                    <PickMenu align="right" label={`${t("Où en êtes-vous ?")} ${t(stageLabel(d.stage))}`} title={t("Où en êtes-vous ?")} value={d.stage} options={options} onPick={(id) => move(d, id)} className={cn("inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-opacity duration-150 hover:opacity-80", STAGE_TONE[d.stage])}>
                      {t(stageLabel(d.stage))}<ChevronDown className="size-4" aria-hidden="true" />
                    </PickMenu>
                  ) : <span className={cn("inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold", STAGE_TONE[d.stage])}>{t(stageLabel(d.stage))}</span>}
                </li>
              );
            })}
          </ul>
        </Card>
      )) : <Card className="p-10 text-center"><Handshake className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{t(q || stage || mine ? "Aucune personne ne correspond." : "Personne à relancer pour le moment.")}</p></Card>}

      <LostDialog deal={lost} pending={pending} onCancel={() => setLost(null)} onConfirm={(reason) => lost && move(lost, "lost", reason)} />
    </div>
  );
}
