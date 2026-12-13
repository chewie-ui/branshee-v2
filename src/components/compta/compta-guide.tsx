"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarClock, CircleAlert, CircleHelp, ExternalLink, MessageCircleQuestion, RotateCcw, Send, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { buildGuide, isComplete, nextDeadlines, visibleQuestions, type Answers } from "@/lib/compta-guide";
import { applyGuideRegime, askComptaAction, saveGuideAnswers } from "@/server/actions/compta-guide";
import { VatSinceForm } from "@/components/compta/vat-since-form";

const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
const REGIME_FR: Record<string, string> = { assujetti: "TVA ajoutée (assujetti)", franchise: "franchise", exempt: "exempté (article 44)" };

/** Guide comptable : questionnaire de situation, puis ce qu'il faut faire, quand, et comment Skydev s'en occupe. */
export function ComptaGuide({ initial, today, canManage, invoiceRegime, ai }: { initial: Answers | null; today: string; canManage: boolean; invoiceRegime: string | null; ai: boolean }) {
  const [answers, setAnswers] = useState<Answers>(initial ?? {});
  const [mode, setMode] = useState<"quiz" | "result">(initial && isComplete(initial) ? "result" : "quiz");
  return mode === "quiz" ? (
    <Quiz answers={answers} setAnswers={setAnswers} canManage={canManage} onDone={() => setMode("result")} />
  ) : (
    <Result answers={answers} setAnswers={setAnswers} today={today} canManage={canManage} invoiceRegime={invoiceRegime} ai={ai} onRedo={() => setMode("quiz")} />
  );
}

function Quiz({ answers, setAnswers, canManage, onDone }: { answers: Answers; setAnswers: (a: Answers) => void; canManage: boolean; onDone: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const qs = visibleQuestions(answers);
  const q = qs[Math.min(step, qs.length - 1)]!;
  const value = answers[q.id];
  const last = step >= qs.length - 1;
  const next = () => {
    if (!last) { setStep(step + 1); return; }
    start(async () => {
      const r = await saveGuideAnswers(answers).catch(() => ({ ok: false as const, error: "Enregistrement impossible. Vérifiez votre connexion." }));
      if (r.ok) { router.refresh(); onDone(); } else setErr(r.error);
    });
  };
  return (
    <Card className="mx-auto max-w-2xl">
      <div className="border-b border-border px-5 py-4">
        <p className="text-sm text-muted">Question {step + 1} sur {qs.length}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true"><div className="h-full rounded-full bg-accent transition-all duration-200" style={{ width: `${((step + 1) / qs.length) * 100}%` }} /></div>
      </div>
      {/* Le padding est sur ce bloc et non sur le fieldset : un legend ignore le padding de son fieldset et se collait au trait. */}
      <div className="p-5">
      <fieldset className="space-y-4">
        <legend className="text-lg font-semibold">{q.title}</legend>
        <p className="flex gap-2 rounded-lg bg-surface-muted p-3 text-sm text-muted"><CircleHelp className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{q.help}</span></p>
        {q.input === "month" ? (
          <div>
            <label htmlFor={`q-${q.id}`} className="mb-1.5 block text-sm font-medium">Mois de début</label>
            <Input id={`q-${q.id}`} type="month" className="max-w-56" value={value ?? ""} max={`${new Date().getFullYear() + 1}-12`} onChange={(e) => { setErr(null); setAnswers({ ...answers, [q.id]: e.target.value || undefined }); }} disabled={!canManage} />
          </div>
        ) : null}
        <div className="space-y-2">
          {q.options.map((o) => (
            <label key={o.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors duration-150", value === o.value ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-muted")}>
              <input type="radio" name={q.id} value={o.value} checked={value === o.value} onChange={() => { setErr(null); setAnswers({ ...answers, [q.id]: o.value }); }} className="mt-1 size-4" disabled={!canManage} />
              <span><span className="font-medium">{o.label}</span>{o.hint ? <span className="block text-sm text-muted">{o.hint}</span> : null}</span>
            </label>
          ))}
        </div>
        {err ? <p className="text-sm text-danger" role="alert">{err}</p> : null}
        <div className="flex justify-between gap-2 pt-2">
          <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>Retour</Button>
          {canManage ? <Button onClick={next} disabled={!value && !q.optional} loading={pending} icon={<ArrowRight className="size-4" aria-hidden="true" />}>{last ? "Voir ma situation" : "Suivant"}</Button> : <p className="text-sm text-muted">Seul un responsable peut répondre.</p>}
        </div>
      </fieldset>
      </div>
    </Card>
  );
}

/**
 * Les réponses du questionnaire, sous forme de réglages : chacune se change seule, sans tout refaire.
 * Régime resté sur « je ne sais pas » : la carte passe en tête et propose le régime des réglages de facturation.
 */
function AnswerSettings({ answers, setAnswers, invoiceRegime, unknown }: { answers: Answers; setAnswers: (a: Answers) => void; invoiceRegime: string | null; unknown: boolean }) {
  const router = useRouter();
  const hint = unknown ? (invoiceRegime === "assujetti" ? "oui" : invoiceRegime === "franchise" ? "franchise" : invoiceRegime === "exempt" ? "article44" : undefined) : undefined;
  const [a, setA] = useState<Answers>(hint ? { ...answers, invoiceVat: hint } : answers);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const qs = visibleQuestions(a).filter((q) => q.input !== "month");
  const changed = qs.some((q) => a[q.id] !== answers[q.id]);
  const complete = isComplete(a);
  const save = () => start(async () => {
    const r = await saveGuideAnswers(a).catch(() => ({ ok: false as const, error: "Enregistrement impossible. Vérifiez votre connexion." }));
    if (r.ok) { setAnswers(a); setMsg({ ok: true, text: "Enregistré. Votre situation et vos échéances sont à jour." }); router.refresh(); } else setMsg({ ok: false, text: r.error });
  });
  return (
    <Card className={cn(unknown && "border-warning/40")}>
      <CardHeader title={unknown ? "Il manque une réponse pour connaître vos échéances" : "Vos réponses"} description={unknown ? `Vous aviez répondu « Je ne sais pas » pour la TVA. Complétez la ligne en orange et enregistrez : vos échéances apparaissent.${hint ? " Le choix proposé vient de vos réglages de facturation : vérifiez-le." : ""}` : "Changez une réponse ici, sans refaire tout le questionnaire."} />
      <div className="divide-y divide-border">
        {qs.map((q) => (
          <div key={q.id} className={cn("grid gap-2 px-5 py-3 sm:grid-cols-[1fr_minmax(0,22rem)] sm:items-center sm:gap-4", !a[q.id] && "bg-warning-soft/40")}>
            <label htmlFor={`set-${q.id}`} className="text-sm font-medium">{q.title}{!a[q.id] ? <span className="mt-0.5 block text-sm font-normal text-warning">À choisir : c&apos;est la réponse qui manque.{q.id !== "invoiceVat" && q.options.some((o) => o.value === "ne_sais_pas") ? " « Je ne sais pas » est accepté ici." : ""}</span> : null}</label>
            <Select id={`set-${q.id}`} value={a[q.id] ?? ""} onChange={(e) => { setMsg(null); setA({ ...a, [q.id]: e.target.value || undefined }); }}>
              {a[q.id] ? null : <option value="">Choisir…</option>}
              {q.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
        <Button onClick={save} disabled={!changed || !complete} loading={pending}>Enregistrer</Button>
        {!complete ? <p className="text-sm text-muted">Il reste une réponse à choisir, sur la ligne en orange : « {qs.find((q) => !a[q.id])?.title} »</p> : null}
        {msg ? <p className={cn("text-sm", msg.ok ? "text-success" : "text-danger")} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}

function Result({ answers, setAnswers, today, canManage, invoiceRegime, ai, onRedo }: { answers: Answers; setAnswers: (a: Answers) => void; today: string; canManage: boolean; invoiceRegime: string | null; ai: boolean; onRedo: () => void }) {
  const router = useRouter();
  const g = buildGuide(answers);
  const deadlines = nextDeadlines(g, today);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const mismatch = g.invoiceRegime && invoiceRegime && g.invoiceRegime !== invoiceRegime;
  const apply = () => start(async () => {
    const r = await applyGuideRegime().catch(() => ({ ok: false as const, error: "Action impossible." }));
    setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <div className="space-y-6">
      {g.regime === "inconnu" && canManage ? <AnswerSettings key="fix" answers={answers} setAnswers={setAnswers} invoiceRegime={invoiceRegime} unknown /> : null}
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Votre situation</p>
            <h2 className="mt-1 text-xl font-semibold">{g.regimeLabel}</h2>
            <p className="mt-1 max-w-prose text-sm">{g.summary}</p>
          </div>
          {canManage ? <Button variant="secondary" size="sm" onClick={onRedo} icon={<RotateCcw className="size-4" aria-hidden="true" />}>Refaire le questionnaire</Button> : null}
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <p className="font-medium">Indépendant depuis</p>
          <p className="mb-3 text-sm text-muted">Le mois de votre inscription (ou de votre première facture avec TVA, si c&apos;est plus tard). Skydev ne vous demande rien pour la période d&apos;avant.</p>
          <VatSinceForm initial={answers.vatSince ?? null} canManage={canManage} />
        </div>
        {mismatch ? (
          <div className="mt-4 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            <p>Vos factures sont réglées sur « {REGIME_FR[invoiceRegime!] ?? invoiceRegime} », mais d&apos;après vos réponses vous êtes en « {REGIME_FR[g.invoiceRegime!]} ». Les mentions de TVA sur vos factures doivent correspondre à votre vraie situation.</p>
            {canManage ? <Button size="sm" className="mt-2" onClick={apply} loading={pending}>Corriger mes factures</Button> : null}
          </div>
        ) : null}
        {msg ? <p className={cn("mt-3 text-sm", msg.ok ? "text-success" : "text-danger")} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      </Card>
      {g.regime !== "inconnu" && canManage ? <AnswerSettings key="set" answers={answers} setAnswers={setAnswers} invoiceRegime={invoiceRegime} unknown={false} /> : null}

      {g.warnings.length ? (
        <ul className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning" role="status">
          {g.warnings.map((w, i) => <li key={i} className="flex gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{w}</span></li>)}
        </ul>
      ) : null}

      {deadlines.length ? (
        <Card>
          <CardHeader title="Vos prochaines échéances TVA" description="Skydev vous prévient dans votre espace 30 jours avant, puis par e-mail 7 jours et 2 jours avant chaque date. Déclaration et paiement se font avant la même date." />
          <ul className="divide-y divide-border text-sm">
            {deadlines.map((d) => (
              <li key={d.date + d.label} className="flex items-center gap-3 px-5 py-3">
                <CalendarClock className="size-4 shrink-0 text-accent" aria-hidden="true" />
                <span className="flex-1">{d.label}</span>
                <span className="font-medium tabular-nums first-letter:uppercase">{fdate(d.date)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Ce que vous devez faire" description="Chaque obligation, quand, comment, et ce que Skydev fait à votre place." />
        <div className="divide-y divide-border">
          {g.obligations.map((o) => (
            <details key={o.id} className="group px-5 py-4" open={o.id === "vat_return" || o.id === "listing"}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                <span>{o.title}</span>
                <ArrowRight className="size-4 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden="true" />
              </summary>
              <div className="mt-3 space-y-3 text-sm">
                <p><b>Quand :</b> {o.when}</p>
                <p><b>C&apos;est quoi :</b> {o.what}</p>
                <div><b>Comment :</b><ol className="mt-1 list-decimal space-y-1 pl-5">{o.how.map((h, i) => <li key={i}>{h}</li>)}</ol></div>
                <p className="flex gap-2 rounded-lg bg-accent-soft p-3 text-accent-soft-foreground"><Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span><b>Skydev s&apos;en occupe :</b> {o.skydev}</span></p>
                {o.link ? (o.link.href.startsWith("/") ? <Link href={o.link.href} className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover">{o.link.label} <ArrowRight className="size-3.5" aria-hidden="true" /></Link> : <a href={o.link.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover">{o.link.label} <ExternalLink className="size-3.5" aria-hidden="true" /></a>) : null}
              </div>
            </details>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="La TVA, expliquée simplement" description="Pour votre situation." />
        <ul className="space-y-2 p-5 text-sm">{g.vatExplained.map((t, i) => <li key={i} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" /><span className="max-w-prose">{t}</span></li>)}</ul>
        <p className="border-t border-border px-5 py-3 text-xs text-muted">Ces explications suivent les règles belges en vigueur (vérifiées en décembre 2026). Skydev est un outil : vous restez responsable de vos déclarations. En cas de doute, le SPF Finances ou un comptable peut confirmer.</p>
      </Card>

      {ai ? <AskBox /> : null}
      <p className="text-sm"><Link href="/app/compta" className="font-medium text-accent hover:text-accent-hover">← Retour à la comptabilité</Link> {g.regime === "assujetti" || g.regime === "mixte" ? <Badge tone="accent" className="ml-2">Cases TVA prêtes dans Comptabilité</Badge> : null}</p>
    </div>
  );
}

function AskBox() {
  const [turns, setTurns] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const ask = (q: string) => {
    const question = q.trim();
    if (!question) return;
    const hist = [...turns, { role: "user" as const, text: question }];
    setTurns(hist);
    setText("");
    setErr(null);
    start(async () => {
      const r = await askComptaAction(hist).catch(() => ({ ok: false as const, error: "Envoi impossible. Vérifiez votre connexion." }));
      if (r.ok) setTurns([...hist, { role: "assistant", text: r.text }]);
      else { setErr(r.error); setTurns(turns); setText(question); }
      requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    });
  };
  const ideas = ["Comment je récupère la TVA de mes achats ?", "Je dois garder mes tickets de caisse ?", "Que se passe-t-il si je déclare en retard ?", "Mes pubs Google Ads, je fais quoi ?"];
  return (
    <Card>
      <CardHeader title="Une question ? Demandez à l'IA" description="Elle répond à partir de votre situation et des règles belges. Si elle n'est pas sûre, elle vous le dit." />
      <div className="space-y-3 p-5">
        {turns.length ? (
          <div className="space-y-3" aria-live="polite">
            {turns.map((t, i) => (
              <div key={i} className={cn("max-w-prose rounded-xl px-4 py-3 text-sm whitespace-pre-wrap", t.role === "user" ? "ml-auto bg-accent text-accent-foreground" : "bg-surface-muted")}>{t.text}</div>
            ))}
            {pending ? <p className="text-sm text-muted" role="status">L&apos;IA réfléchit…</p> : null}
            <div ref={end} />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {ideas.map((q) => <button key={q} type="button" onClick={() => ask(q)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><MessageCircleQuestion className="size-4 text-accent" aria-hidden="true" />{q}</button>)}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex items-end gap-2">
          <Textarea aria-label="Votre question" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1500} placeholder="Ex. : j'ai acheté un ordinateur, je récupère la TVA ?" className="flex-1" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }} />
          <Button type="submit" loading={pending} disabled={!text.trim()} icon={<Send className="size-4" aria-hidden="true" />}>Demander</Button>
        </form>
        {err ? <p className="text-sm text-danger" role="alert">{err}</p> : null}
      </div>
    </Card>
  );
}
