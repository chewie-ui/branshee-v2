"use client";

import { useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { saveNotifications } from "@/server/actions/settings";
import { Section, SettingsForm, Toggle } from "./settings-form";
import { useT } from "@/components/app-locale";

type N = {
  reminderDelayHours: number;
  confirmationMessage: string;
  reminderMessage: string;
  cancellationMessage: string;
  emailOwnerOnNewBooking: boolean;
  emailOwnerOnCancellation: boolean;
  reminderPaymentMethods: string[];
  reminderPaymentNote: string;
};

const METHODS = [
  { v: "carte", l: "Carte bancaire" },
  { v: "especes", l: "Espèces" },
  { v: "qr_code", l: "QR code (Payconiq…)" },
  { v: "virement", l: "Virement" },
];

type Sample = { business: string; service: string; place: string; online: boolean; hasLink: boolean };

/** Ce que le client reçoit, avec une vraie prestation de l'entreprise. */
function MailPreview({ title, sample, message, note, pay }: { title: string; sample: Sample; message: string; note: string; pay?: string }) {
  const t = useT();
  const line = (label: string, value: string) => <p><span className="block text-sm text-muted">{label}</span><span className="font-semibold">{value}</span></p>;
  return (
    <div className="h-fit rounded-2xl bg-surface-muted p-4" aria-label={t("Aperçu de l'e-mail")}>
      <p className="mb-3 text-sm font-medium text-muted">{t("Ce que reçoit votre client")}</p>
      <div className="space-y-4 rounded-xl bg-surface p-5 text-base">
        <p className="text-lg font-semibold">{title}</p>
        {message.trim() ? <p className="rounded-lg border-l-4 border-accent bg-surface-muted px-4 py-3 break-words whitespace-pre-line">{message.trim()}</p> : null}
        <div className="space-y-3">
          {line(t("Prestation"), sample.service)}
          {line(t("Date"), t("Jeudi 12 mars à 10:30"))}
          {line(sample.online ? t("Lieu") : t("Adresse"), sample.place)}
          {pay ? line(t("Paiement sur place"), pay) : null}
        </div>
        <div className="flex flex-wrap gap-2 text-sm font-semibold" aria-hidden="true">
          {sample.hasLink ? <span className="rounded-lg bg-accent px-4 py-2.5 text-accent-foreground">{t("Rejoindre la réunion")}</span> : null}
          <span className={cn("rounded-lg px-4 py-2.5", sample.hasLink ? "border border-border-strong" : "bg-accent text-accent-foreground")}>{t("Voir ou annuler")}</span>
        </div>
        <p className="text-sm text-muted">{note}</p>
      </div>
    </div>
  );
}

const TWO = "grid grid-cols-1 gap-6 lg:grid-cols-2";

/** Confirmation : le mot du professionnel et l'aperçu. */
function ConfirmationFields({ n, sample }: { n: N; sample: Sample }) {
  const t = useT();
  const [message, setMessage] = useState(n.confirmationMessage);
  return (
    <div className={TWO}>
      <Field label={t("Votre message (facultatif)")} htmlFor="confirmationMessage" hint={t("Ex. : « Pensez à apporter votre prescription et une serviette. »")}>
        <Textarea id="confirmationMessage" name="confirmationMessage" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={500} />
      </Field>
      <MailPreview title={t("Votre rendez-vous est confirmé")} sample={sample} message={message} note={t("Un empêchement ? Annulez depuis le lien ci-dessus pour libérer le créneau.")} />
    </div>
  );
}

/** Rappel : délai, message, modes de paiement, et l'aperçu. */
function ReminderFields({ n, sample }: { n: N; sample: Sample }) {
  const t = useT();
  const [delay, setDelay] = useState(String(n.reminderDelayHours));
  const [message, setMessage] = useState(n.reminderMessage);
  const [methods, setMethods] = useState(n.reminderPaymentMethods);
  const [note, setNote] = useState(n.reminderPaymentNote);
  const pay = [METHODS.filter((m) => methods.includes(m.v)).map((m) => t(m.l)).join(", "), note.trim()].filter(Boolean).join(" — ");

  return (
    <div className={TWO}>
      <div className="space-y-5">
        <Field label={t("Quand l'envoyer ?")} htmlFor="reminderDelayHours">
          <Select id="reminderDelayHours" name="reminderDelayHours" value={delay} onChange={(e) => setDelay(e.target.value)}>
            <option value="0">{t("Pas de rappel")}</option>
            {[6, 12, 24, 48, 72].map((h) => <option key={h} value={h}>{t("{h} heures avant", { h })}</option>)}
          </Select>
        </Field>
        <Field label={t("Votre message (facultatif)")} htmlFor="reminderMessage">
          <Textarea id="reminderMessage" name="reminderMessage" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={500} />
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t("Modes de paiement rappelés")}</legend>
          <div className="flex flex-wrap gap-2">
            {METHODS.map((m) => {
              const on = methods.includes(m.v);
              return (
                <label key={m.v} className={cn("inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent", on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted")}>
                  <input type="checkbox" name="reminderPaymentMethods" value={m.v} checked={on} onChange={() => setMethods((l) => (on ? l.filter((x) => x !== m.v) : [...l, m.v]))} className="sr-only" />
                  {t(m.l)}
                </label>
              );
            })}
          </div>
        </fieldset>
        <Field label={t("Précisions sur le paiement (facultatif)")} htmlFor="reminderPaymentNote" hint={t("Ex. « Pas de carte American Express. »")}>
          <Input id="reminderPaymentNote" name="reminderPaymentNote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </div>
      {delay === "0" ? <p className="h-fit rounded-2xl bg-surface-muted p-5 text-base text-muted">{t("Aucun rappel ne sera envoyé.")}</p> : <MailPreview title={t("Rappel de votre rendez-vous")} sample={sample} message={message} pay={pay} note={t("Un empêchement ? Merci d'annuler dès que possible pour libérer le créneau.")} />}
    </div>
  );
}

export function NotificationsForm({ n, sample }: { n: N; sample: Sample }) {
  const t = useT();
  return (
    <SettingsForm action={saveNotifications}>
      {() => (
        <>
          <Section title={t("Confirmation")} description={t("Envoyée dès que le rendez-vous est pris. La date, le lieu et le lien de la réunion sont ajoutés automatiquement.")}>
            <ConfirmationFields n={n} sample={sample} />
          </Section>
          <Section title={t("Rappel automatique")} description={t("Envoyé par e-mail au client avant chaque rendez-vous.")}>
            <ReminderFields n={n} sample={sample} />
          </Section>
          <Section title={t("Annulation")} description={t("Envoyée quand un rendez-vous est annulé.")}>
            <Field label={t("Votre message (facultatif)")} htmlFor="cancellationMessage">
              <Textarea id="cancellationMessage" name="cancellationMessage" defaultValue={n.cancellationMessage} rows={3} maxLength={500} />
            </Field>
          </Section>
          <Section title={t("Emails que vous recevez")} description={t("Envoyés au propriétaire et au praticien concerné.")}>
            <Toggle name="emailOwnerOnNewBooking" defaultChecked={n.emailOwnerOnNewBooking} label={t("Nouvelle réservation en ligne")} />
            <Toggle name="emailOwnerOnCancellation" defaultChecked={n.emailOwnerOnCancellation} label={t("Annulation par un client")} />
          </Section>
        </>
      )}
    </SettingsForm>
  );
}
