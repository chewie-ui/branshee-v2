"use client";

import { useBrandName } from "@/components/brand-context";

import { useState, useTransition } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2 } from "lucide-react";
import { CopyLink } from "@/components/app/copy-link";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { addExistingToGoogle, disconnectGoogleCalendar, regenerateCalendarFeed } from "@/server/actions/integrations";
import { useT } from "@/components/app-locale";

type Counts = { upcoming: number; past: number };

/** Juste après la connexion (ou plus tard, sur demande) : ajouter les rendez-vous déjà pris ? Oui ou non. */
function AddExisting({ counts, ask }: { counts: Counts; ask: boolean }) {
  const t = useT();
  const [step, setStep] = useState<"closed" | "ask" | "done" | "no" | "error">(ask ? "ask" : "closed");
  const [upcoming, setUpcoming] = useState(true);
  const [past, setPast] = useState(false);
  const [pending, start] = useTransition();
  if (!counts.upcoming && !counts.past) return null;
  if (step === "closed") return <Button variant="secondary" size="sm" onClick={() => setStep("ask")}>{t("Ajouter mes rendez-vous déjà pris")}</Button>;
  if (step === "done") return <p className="text-sm font-medium text-success" role="status">{t("Vos rendez-vous arrivent dans Google Agenda. Cela peut prendre quelques minutes.")}</p>;
  if (step === "no") return <p className="text-sm text-muted" role="status">{t("C'est noté. Seuls vos nouveaux rendez-vous seront ajoutés.")}</p>;
  const row = "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 text-base";
  return (
    <div className="space-y-4 rounded-2xl bg-surface-muted p-5">
      <p className="text-base font-semibold">{t("Voulez-vous ajouter vos rendez-vous déjà pris à Google Agenda ?")}</p>
      <div className="space-y-2">
        {counts.upcoming ? <label className={`${row} bg-surface`}><input type="checkbox" className="size-5 accent-accent" checked={upcoming || past} disabled={past} onChange={(e) => setUpcoming(e.target.checked)} />{t("Rendez-vous à venir ({n})", { n: counts.upcoming })}</label> : null}
        {counts.past ? <label className={`${row} bg-surface`}><input type="checkbox" className="size-5 accent-accent" checked={past} onChange={(e) => setPast(e.target.checked)} />{t("Rendez-vous passés ({n})", { n: counts.past })}</label> : null}
      </div>
      {step === "error" ? <p className="text-sm text-danger" role="alert">{t("L'ajout n'a pas pu démarrer. Réessayez.")}</p> : null}
      <div className="flex gap-3">
        <Button loading={pending} disabled={!past && !(upcoming && counts.upcoming)} onClick={() => start(async () => { setStep((await addExistingToGoogle(past)).ok ? "done" : "error"); })}>{t("Oui, les ajouter")}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => setStep(ask ? "no" : "closed")}>{t("Non")}</Button>
      </div>
    </div>
  );
}

export function GoogleCalendarCard({ configured, allowed, connectedEmail, broken, counts, ask }: { configured: boolean; allowed: boolean; connectedEmail: string | null; /** Google n'accepte plus l'accès. */ broken: boolean; counts: Counts; ask: boolean }) {
  const t = useT();
  const brandName = useBrandName();
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title={t("Google Agenda")} description={`Vos rendez-vous ${brandName} apparaissent dans votre Google Agenda, et vos événements personnels bloquent les créneaux en ligne.`} />
      <div className="p-5">
        {!configured ? (
          <p className="text-sm text-muted">{t("La synchronisation avec Google Agenda arrive bientôt.")}</p>
        ) : connectedEmail && broken ? (
          <div className="space-y-4">
            <p className="flex items-start gap-3 text-base"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" /><span>{t("La connexion avec {email} a expiré : vos rendez-vous ne sont plus envoyés. Reconnectez votre agenda.", { email: connectedEmail })}</span></p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/auth/google?intention=agenda" prefetch={false} icon={<CalendarDays className="size-4" aria-hidden="true" />}>{t("Reconnecter Google Agenda")}</ButtonLink>
              <Button variant="ghost" loading={pending} onClick={() => start(async () => { await disconnectGoogleCalendar(); })}>{t("Déconnecter")}</Button>
            </div>
          </div>
        ) : connectedEmail ? (
          <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
            <p className="flex-1 text-sm">{t("Connecté à")} <span className="font-medium">{connectedEmail}</span>{allowed ? "" : " — synchronisation en pause (abonnement requis)"}.</p>
            <Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => { await disconnectGoogleCalendar(); })}>{t("Déconnecter")}</Button>
          </div>
          {allowed ? <AddExisting counts={counts} ask={ask} /> : null}
          </div>
        ) : (
          <ButtonLink href="/auth/google?intention=agenda" prefetch={false} icon={<CalendarDays className="size-4" aria-hidden="true" />} variant={allowed ? "primary" : "secondary"}>
            {t("Connecter Google Agenda")}
          </ButtonLink>
        )}
      </div>
    </Card>
  );
}

export function CalendarFeedCard({ origin, token }: { origin: string; token: string | null }) {
  const t = useT();
  const [tok, setTok] = useState(token);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title={t("Flux d'agenda (iCal)")} description={t("Abonnez Apple Calendrier, Outlook ou Google Agenda à vos rendez-vous. Mise à jour automatique (toutes les heures environ selon l'application).")} />
      <div className="space-y-4 p-5 text-sm">
        {tok ? <CopyLink url={`${origin}/ical/${tok}`} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={pending} onClick={() => start(async () => { const r = await regenerateCalendarFeed(); setTok(r.token); })}>{tok ? t("Générer un nouveau lien") : t("Créer mon lien")}</Button>
        </div>
        {t ? <p className="text-muted">{t("Ce lien est personnel : il donne accès à vos rendez-vous. Générer un nouveau lien désactive l'ancien.")}</p> : null}
        <details>
          <summary className="cursor-pointer font-medium text-accent">{t("Comment l'ajouter ?")}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            <li>{t("Google Agenda : « Autres agendas » → « + » → « À partir de l'URL », collez le lien.")}</li>
            <li>{t("Apple Calendrier : Fichier → Nouvel abonnement à un calendrier, collez le lien.")}</li>
            <li>{t("Outlook : Ajouter un calendrier → S'abonner à partir du web, collez le lien.")}</li>
          </ul>
        </details>
      </div>
    </Card>
  );
}
