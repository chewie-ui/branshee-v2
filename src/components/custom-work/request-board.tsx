"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { REQUEST_STATUS, clientCan, fmtEuros, type RequestStatus } from "@/lib/custom-work";
import { answerCustomRequest, submitCustomRequest } from "@/server/actions/custom-work";
import { useT } from "@/components/app-locale";
import { intlLocale } from "@/lib/i18n/app";

type Req = { id: string; title: string; description: string; app: string | null; status: string; setupCents: number | null; monthlyCents: number | null; reply: string | null; createdAt: string };
type Res = { ok: boolean; message?: string; error?: string };
const TONE: Record<string, string> = { neutral: "bg-surface-muted text-muted", accent: "bg-accent-soft text-accent", warning: "bg-warning-soft text-warning", success: "bg-success-soft text-success", danger: "bg-danger-soft text-danger" };

/** Sur mesure : décrire une demande, suivre le prix et l'avancement. */
export function RequestBoard({ requests, apps, canRequest, features, defaultApp = "", contact = { email: "", phone: "" } }: { requests: Req[]; apps: { id: string; name: string }[]; canRequest: boolean; features: { label: string; monthly: number }[]; defaultApp?: string; contact?: { email: string; phone: string } }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState({ appId: defaultApp, title: "", description: "", email: contact.email, phone: contact.phone });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(intlLocale(t.locale), { dateStyle: "medium" }).format(new Date(iso));
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: t("Envoi impossible. Vérifiez votre connexion.") }));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? t("Fait.")) : (r.error ?? t("Action impossible.")) });
      if (r.ok) after?.();
      router.refresh();
    });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("Sur mesure")}</h1>
        <p className="mt-1 max-w-4xl text-muted">{t("Une modif dans n'importe quelle app (« dans RDV, je voudrais… »), ou une app entièrement nouvelle pour votre métier : décrivez-la. Vous recevez un prix fixe ; une fois accepté, on le construit rien que pour vous, dans vos apps.")}</p>
      </div>
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {canRequest ? (
        <Card>
          <CardHeader title={t("Nouvelle demande")} />
          <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); run(() => submitCustomRequest(f), () => setF((x) => ({ ...x, appId: "", title: "", description: "" }))); }}>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,280px)_1fr]">
              <Field label={t("Pour quelle app ?")} htmlFor="cr-app">
                <Select id="cr-app" value={f.appId} onChange={(e) => setF({ ...f, appId: e.target.value })}>
                  <option value="">{t("Une nouvelle app, de zéro")}</option>
                  {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
              <Field label={t("En une phrase")} htmlFor="cr-title"><Input id="cr-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} placeholder={t("Ex. : un acompte différent selon la prestation")} /></Field>
            </div>
            <Field label={t("Expliquez ce que vous voulez")} htmlFor="cr-desc" hint={t("Comment vous travaillez aujourd'hui, ce qui vous fait perdre du temps, ce que vous aimeriez voir à l'écran.")}><Textarea id="cr-desc" rows={6} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={5000} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Votre email")} htmlFor="cr-email"><Input id="cr-email" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={200} /></Field>
              <Field label={t("Votre téléphone")} htmlFor="cr-phone"><Input id="cr-phone" type="tel" autoComplete="tel" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} maxLength={40} placeholder="0470 12 34 56" /></Field>
            </div>
            <p className="text-sm text-muted">{t("On vous contacte pour bien comprendre ce que vous voulez, puis on vous envoie un prix fixe. Rien n'est lancé sans votre accord.")}</p>
            <div><Button type="submit" loading={pending} icon={<Send className="size-4" aria-hidden="true" />}>{t("Envoyer la demande")}</Button></div>
          </form>
        </Card>
      ) : <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-muted">{t("Les demandes sur mesure sont faites par le responsable de l'entreprise.")}</p>}

      <div className="space-y-6">
      {features.length ? (
        <Card>
          <CardHeader title={t("Vos fonctionnalités sur mesure")} />
          <ul className="divide-y divide-border text-sm">{features.map((x) => <li key={x.label} className="flex justify-between gap-3 px-5 py-3"><span className="inline-flex items-center gap-2"><Wand2 className="size-4 text-accent" aria-hidden="true" />{t(x.label)}</span>{x.monthly ? <span className="tabular-nums text-muted">{fmtEuros(x.monthly)} / mois</span> : null}</li>)}</ul>
        </Card>
      ) : null}

      <section aria-labelledby="cr-list" className="space-y-3">
        <h2 id="cr-list" className="text-lg font-semibold">{t("Vos demandes")}</h2>
        {!requests.length ? <p className="rounded-xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted">{t("Aucune demande pour l'instant. Envoyez la première : on vous répond avec un prix fixe.")}</p> : null}
        {requests.map((r) => {
          const st = REQUEST_STATUS[r.status as RequestStatus] ?? REQUEST_STATUS.new;
          const price = [r.setupCents ? `${fmtEuros(r.setupCents)} une fois` : null, r.monthlyCents ? `${fmtEuros(r.monthlyCents)} par mois en plus` : null].filter(Boolean).join(" + ");
          return (
            <Card key={r.id} className="space-y-2 p-5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex-1 font-medium">{t(r.title)}</p>
                <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", TONE[st.tone])}>{t(st.label)}</span>
              </div>
              <p className="text-muted">{r.app ? `${r.app} · ` : ""}demandée le {fmtDate(r.createdAt)}</p>
              <p className="line-clamp-3 whitespace-pre-line">{t(r.description)}</p>
              {r.reply ? <p className="rounded-lg bg-surface-muted px-3 py-2 whitespace-pre-line"><b>{t("Skydev :")}</b> {r.reply}</p> : null}
              {r.status === "quoted" && price ? <p className="font-medium">Prix proposé : {price}</p> : null}
              {canRequest ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {clientCan(r.status, "accept") ? <Button size="sm" disabled={pending} onClick={() => run(() => answerCustomRequest(r.id, "accept"))}>{t("Accepter le prix")}</Button> : null}
                  {clientCan(r.status, "decline") ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => answerCustomRequest(r.id, "decline"))}>Refuser</Button> : null}
                  {clientCan(r.status, "cancel") ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => answerCustomRequest(r.id, "cancel"))}>{t("Annuler la demande")}</Button> : null}
                </div>
              ) : null}
            </Card>
          );
        })}
      </section>
      </div>
      </div>
    </div>
  );
}
