import "server-only";
import { isDemoBusiness } from "@/server/demo-flag";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { businesses, emailLogs } from "@/db/schema";
import { isStaging } from "@/lib/staging";
import { brandForHost, visitedHost } from "@/lib/brand";

export type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: string;
  replyTo?: string | null;
  businessId?: string | null;
  appointmentId?: string | null;
  /** En-têtes supplémentaires (ex. List-Unsubscribe des campagnes). */
  headers?: Record<string, string>;
};

let transporter: Transporter | null | undefined;

/**
 * Transport SMTP défini par SMTP_URL (ex. smtps://user:pass@smtp-relay.brevo.com:465).
 * Sans SMTP_URL (développement), les e-mails ne partent pas : ils sont affichés dans la console
 * et journalisés avec le statut « logged ».
 */
function getTransport() {
  if (transporter !== undefined) return transporter;
  transporter = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
  return transporter;
}

/**
 * Marque de la requête qui déclenche l'e-mail (inscription, code, invitation… faits sur une adresse Skydev).
 * Hors requête (tâches planifiées), `headers()` est indisponible : on garde Branshee.
 */
async function requestBrand() {
  try {
    const { headers } = await import("next/headers");
    return brandForHost(visitedHost(await headers()));
  } catch {
    return process.env.FORCE_BRAND === "skydev" ? ("skydev" as const) : ("branshee" as const);
  }
}

/** La marque de l'établissement concerné passe avant l'adresse visitée (tâches planifiées, emails à l'équipe). */
async function mailBrand(businessId?: string | null) {
  // Depuis la bascule (22/11/2026), Branshee est devenu Skydev : tous les e-mails sont signés Skydev.
  if (process.env.BRANSHEE_TO_SKYDEV === "1") return "skydev" as const;
  if (businessId) {
    const [b] = await db.select({ brand: businesses.brand }).from(businesses).where(eq(businesses.id, businessId)).catch(() => []);
    if (b?.brand === "skydev" || b?.brand === "branshee") return b.brand;
  }
  return requestBrand();
}

/** Emails déclenchés depuis Skydev : le nom « Branshee » devient « Skydev » (les liens restent ceux de l'application). */
function asSkydev(mail: OutgoingEmail): OutgoingEmail {
  const swap = (t: string) => t.replace(/Branshee/g, "Skydev");
  // Pied des e-mails aux clients des professionnels (« rendez-vous géré avec Skydev ») : le nom devient un lien vers skydev.be,
  // pour que les clients qui sont eux-mêmes indépendants découvrent Skydev.
  const link = (h: string) =>
    h.replace(/(géré avec|managed with|beheerd met|verwaltet mit|gestionada con|gestito con) Skydev/g, '$1 <a href="https://skydev.be/?utm_source=email&amp;utm_medium=footer" style="color:#71717a;text-decoration:underline">Skydev</a>');
  return { ...mail, subject: swap(mail.subject), html: link(swap(mail.html)), text: swap(mail.text).replace(/(géré avec|managed with) Skydev/g, "$1 Skydev (skydev.be)") };
}

export async function sendEmail(input: OutgoingEmail): Promise<boolean> {
  const skydev = (await mailBrand(input.businessId)) === "skydev";
  const mail = skydev ? asSkydev(input) : input;
  const from = skydev ? (process.env.MAIL_FROM_SKYDEV ?? "Skydev <no-reply@branshee.com>") : (process.env.MAIL_FROM ?? "Branshee <no-reply@branshee.com>");
  const transport = getTransport();
  let status: "sent" | "failed" | "logged" = "logged";
  let error: string | null = null;

  // Version de test : aucun e-mail ne part vers les vrais destinataires.
  const staging = isStaging();
  const redirect = staging ? process.env.STAGING_EMAIL_TO?.trim() : null;
  try {
    // Compte de démonstration : adresse fictive, rien ne part.
    if (/@demo\.skydev\.be$/i.test(mail.to) || (input.businessId && (await isDemoBusiness(input.businessId)))) status = "logged";
    else if (transport && (!staging || redirect)) {
      await transport.sendMail({ from, to: redirect || mail.to, subject: redirect ? `[TEST → ${mail.to}] ${mail.subject}` : mail.subject, html: mail.html, text: mail.text, replyTo: redirect ? undefined : (mail.replyTo ?? undefined), headers: mail.headers });
      status = "sent";
    } else {
      // En production, jamais le contenu (codes, noms de patients) dans les journaux.
      if (process.env.NODE_ENV === "production") console.warn(`[email] non envoyé (SMTP absent) : ${mail.template} → @${mail.to.split("@")[1] ?? "?"}`);
      else console.info(`\n[email:dev] → ${mail.to}\n  Sujet : ${mail.subject}\n${mail.text.split("\n").map((l) => "  " + l).join("\n")}\n`);
    }
  } catch (e) {
    status = "failed";
    error = e instanceof Error ? e.message.slice(0, 500) : String(e);
    console.error(`[email] échec d'envoi à ${mail.to} :`, error);
  }

  await db
    .insert(emailLogs)
    .values({ businessId: mail.businessId ?? null, appointmentId: mail.appointmentId ?? null, template: mail.template, toEmail: mail.to, subject: mail.subject, status, error })
    .catch((e) => console.error("[email] journalisation impossible :", e));
  return status !== "failed";
}
