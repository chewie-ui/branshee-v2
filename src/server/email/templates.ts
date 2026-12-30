import "server-only";
import { createT, getMessages, type T } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { mapsLink } from "@/lib/place";

/** Échappement HTML : tout ce qui vient d'un utilisateur passe par ici. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Detail = { label: string; value: string; /** Lien sous la valeur (itinéraire). */ link?: { label: string; url: string } };
type Layout = {
  lang?: string;
  preheader: string;
  title: string;
  intro: string;
  /** Lien de désabonnement (campagnes marketing). */
  unsubscribe?: string;
  /** Message écrit par le pro, affiché en citation. */
  quote?: string;
  details?: Detail[];
  cta?: { label: string; url: string };
  /** Bouton principal, au-dessus de `cta` (rejoindre la réunion). */
  join?: { label: string; url: string } | null;
  note?: string;
  footer: string;
};

/** Gabarit commun : tableaux et styles en ligne pour un rendu correct dans tous les clients mail. */
function render(l: Layout): { html: string; text: string } {
  const details = l.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;border-radius:10px;margin:24px 0">
        <tr><td style="padding:16px 20px">
          ${l.details.map((d) => `<p style="margin:0 0 8px;font-size:14px;line-height:20px;color:#52525b">${esc(d.label)}<br><strong style="color:#18181b;font-size:15px">${esc(d.value)}</strong>${d.link ? `<br><a href="${esc(d.link.url)}" style="color:#4f46e5;font-weight:600">${esc(d.link.label)}</a>` : ""}</p>`).join("")}
        </td></tr>
      </table>`
    : "";
  const button = (b: { label: string; url: string }, main: boolean, last: boolean) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 ${last ? 24 : 0}px"><tr><td style="border-radius:8px;${main ? "background:#4f46e5" : "background:#ffffff;border:1px solid #d4d4d8"}">
        <a href="${esc(b.url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:${main ? "#ffffff" : "#18181b"};text-decoration:none">${esc(b.label)}</a>
      </td></tr></table>`;
  const cta = [l.join, l.cta].filter((b) => !!b).map((b, i, all) => button(b, i === 0, i === all.length - 1)).join("");

  const html = `<!doctype html><html lang="${l.lang ?? "fr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(l.title)}</title></head>
<body style="margin:0;padding:0;background:#f6f6f7;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <span style="display:none;max-height:0;overflow:hidden">${esc(l.preheader)}</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f7;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px">
        <tr><td style="padding:32px 28px">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:28px;color:#18181b">${esc(l.title)}</h1>
          <p style="margin:0;font-size:15px;line-height:23px;color:#3f3f46;white-space:pre-line">${esc(l.intro)}</p>
          ${l.quote ? `<p style="margin:16px 0 0;padding:12px 16px;border-left:3px solid #4f46e5;background:#f4f4f5;border-radius:6px;font-size:15px;line-height:23px;color:#18181b">${esc(l.quote).replace(/\n/g, "<br>")}</p>` : ""}
          ${details}
          ${cta}
          ${l.note ? `<p style="margin:0;font-size:13px;line-height:20px;color:#52525b">${esc(l.note)}</p>` : ""}
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#71717a">${esc(l.footer)}</p>
      ${l.unsubscribe ? `<p style="margin:6px 0 0;font-size:12px;line-height:18px;color:#71717a"><a href="${esc(l.unsubscribe)}" style="color:#71717a">Se désabonner</a></p>` : ""}
    </td></tr>
  </table>
</body></html>`;

  const text = [l.title, "", l.intro, "", ...(l.quote ? [l.quote, ""] : []), ...(l.details ?? []).map((d) => `${d.label} : ${d.value}${d.link ? ` (${d.link.label} : ${d.link.url})` : ""}`), ...(l.join ? ["", `${l.join.label} : ${l.join.url}`] : []), ...(l.cta ? ["", `${l.cta.label} : ${l.cta.url}`] : []), ...(l.note ? ["", l.note] : []), "", "—", l.footer, ...(l.unsubscribe ? [`Se désabonner : ${l.unsubscribe}`] : [])].join("\n");
  return { html, text };
}

export type AppointmentInfo = {
  businessName: string;
  serviceName: string;
  when: string;
  memberName: string | null;
  address: string | null;
  /** Rendez-vous en ligne ; `meetingUrl` : lien de la réunion, s'il y en a un. */
  online?: boolean;
  meetingUrl?: string | null;
  customerName: string;
  manageUrl: string;
  businessPhone: string | null;
  /** Forfait Pro+ : pas de mention Branshee dans les e-mails aux clients. */
  noBranding?: boolean;
  /** Langue du client (emails clients uniquement ; les e-mails au pro restent en français). */
  locale?: Locale | null;
};

function apptDetails(a: AppointmentInfo, t: T = tFor("fr")): Detail[] {
  return [
    { label: t("email.service"), value: a.serviceName },
    { label: t("email.date"), value: a.when },
    ...(a.memberName ? [{ label: t("email.with"), value: a.memberName }] : []),
    ...(a.online ? [{ label: t("email.where"), value: t("common.online") }] : a.address ? [{ label: t("email.address"), value: a.address, link: { label: t("page.directions"), url: mapsLink(a.address) } }] : []),
  ];
}

/** Modes de paiement rappelés dans l'e-mail de rappel (mêmes codes que l'ancien Branshee). */
export const PAYMENT_LABELS: Record<string, string> = { carte: "Carte bancaire", especes: "Espèces", qr_code: "QR code (Payconiq…)", virement: "Virement" };

const tFor = (locale?: Locale | null) => createT(getMessages(locale ?? "fr"));
const footerFor = (t: T, business: string, phone: string | null, noBranding?: boolean) => t(noBranding ? "email.footerNoBrand" : "email.footer", { business, phone: phone ? ` · ${phone}` : "" });
const clientFooter = (a: AppointmentInfo) => footerFor(tFor(a.locale), a.businessName, a.businessPhone, a.noBranding);
const firstName = (n: string) => n.split(" ")[0] ?? n;
/** Gabarit d'un e-mail client, dans la langue choisie à la réservation. */
const customer = (a: AppointmentInfo) => {
  const t = tFor(a.locale);
  return { t, lang: a.locale ?? "fr", name: firstName(a.customerName), business: a.businessName, details: apptDetails(a, t), join: a.meetingUrl ? { label: t("email.join"), url: a.meetingUrl } : null, footer: clientFooter(a) };
};

export const emails = {
  bookingConfirmed(a: AppointmentInfo, customMessage?: string | null) {
    const c = customer(a);
    return {
      subject: c.t("email.confirmedSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: `${a.serviceName}, ${a.when}`,
        title: c.t("email.confirmedTitle"),
        intro: c.t("email.confirmedIntro", { name: c.name, business: c.business }),
        details: c.details,
        join: c.join,
        cta: { label: c.t("email.seeOrCancel"), url: a.manageUrl },
        quote: customMessage || undefined,
        note: c.t("email.confirmedNote"),
        footer: c.footer,
      }),
    };
  },

  bookingRequested(a: AppointmentInfo) {
    const c = customer(a);
    return {
      subject: c.t("email.requestedSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: c.t("email.requestedPre", { business: c.business }),
        title: c.t("email.requestedTitle"),
        intro: c.t("email.requestedIntro", { name: c.name, business: c.business }),
        details: c.details,
        cta: { label: c.t("email.followRequest"), url: a.manageUrl },
        footer: c.footer,
      }),
    };
  },

  requestAccepted(a: AppointmentInfo, customMessage?: string | null) {
    const c = customer(a);
    return {
      subject: c.t("email.confirmedSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: c.t("email.acceptedPre", { business: c.business }),
        title: c.t("email.acceptedTitle"),
        intro: c.t("email.acceptedIntro", { name: c.name, business: c.business }),
        details: c.details,
        join: c.join,
        cta: { label: c.t("email.seeAppointment"), url: a.manageUrl },
        quote: customMessage || undefined,
        footer: c.footer,
      }),
    };
  },

  requestRefused(a: AppointmentInfo, bookingUrl: string, reason?: string | null) {
    const c = customer(a);
    return {
      subject: c.t("email.refusedSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: c.t("email.refusedPre"),
        title: c.t("email.refusedTitle"),
        intro: c.t("email.refusedIntro", { name: c.name, business: c.business }),
        details: c.details,
        cta: { label: c.t("email.otherSlot"), url: bookingUrl },
        note: reason ? c.t("email.messageFrom", { business: c.business, message: reason }) : undefined,
        footer: c.footer,
      }),
    };
  },

  cancelledForCustomer(a: AppointmentInfo, bookingUrl: string, customMessage?: string | null, fee?: { kind: "charged" | "kept"; amount: string } | null) {
    const c = customer(a);
    const feeNote = fee ? c.t(fee.kind === "charged" ? "email.cancelFeeCharged" : "email.cancelFeeKept", { amount: fee.amount }) : null;
    return {
      subject: c.t("email.cancelledSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: `${a.serviceName}, ${a.when}`,
        title: c.t("email.cancelledTitle"),
        intro: c.t("email.cancelledIntro", { name: c.name, business: c.business }),
        details: c.details,
        cta: { label: c.t("email.rebook"), url: bookingUrl },
        quote: customMessage || undefined,
        note: feeNote ?? undefined,
        footer: c.footer,
      }),
    };
  },

  rescheduled(a: AppointmentInfo, previousWhen: string, message?: string | null) {
    const c = customer(a);
    return {
      subject: c.t("email.rescheduledSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: c.t("email.rescheduledPre", { when: a.when }),
        title: c.t("email.rescheduledTitle"),
        intro: c.t("email.rescheduledIntro", { name: c.name, business: c.business, previous: previousWhen }),
        details: c.details,
        join: c.join,
        cta: { label: c.t("email.seeOrCancel"), url: a.manageUrl },
        note: message ? c.t("email.messageFrom", { business: c.business, message }) : c.t("email.rescheduledNote"),
        footer: c.footer,
      }),
    };
  },

  customMessage(a: AppointmentInfo, message: string) {
    const c = customer(a);
    return {
      subject: c.t("email.customSubject", { business: c.business }),
      ...render({
        lang: c.lang,
        preheader: message.slice(0, 90),
        title: c.t("email.customTitle", { business: c.business }),
        intro: c.t("email.customIntro", { name: c.name, business: c.business }),
        quote: message,
        details: c.details,
        join: c.join,
        cta: { label: c.t("email.seeOrCancel"), url: a.manageUrl },
        footer: c.footer,
      }),
    };
  },

  waitlistSpot(p: { name: string; businessName: string; day: string; serviceName: string | null; bookingUrl: string; businessPhone: string | null; locale?: Locale | null }) {
    const t = tFor(p.locale);
    return {
      subject: t("email.waitlistSubject", { business: p.businessName }),
      ...render({
        lang: p.locale ?? "fr",
        preheader: t("email.waitlistPre", { day: p.day.charAt(0).toUpperCase() + p.day.slice(1) }),
        title: t("email.waitlistTitle"),
        intro: t("email.waitlistIntro", { name: firstName(p.name), business: p.businessName, day: p.day, service: p.serviceName ? ` (${p.serviceName})` : "" }),
        cta: { label: t("email.waitlistCta"), url: p.bookingUrl },
        note: t("email.waitlistNote"),
        footer: footerFor(t, p.businessName, p.businessPhone),
      }),
    };
  },

  reminder(a: AppointmentInfo, customMessage?: string | null, payment?: { methods: string[]; note?: string | null }) {
    const c = customer(a);
    const labels = getMessages(a.locale ?? "fr").email.payLabels as Record<string, string>;
    const methods = (payment?.methods ?? []).map((m) => labels[m]).filter(Boolean);
    const pay = [methods.join(", "), payment?.note?.trim()].filter(Boolean).join(" — ");
    return {
      subject: c.t("email.reminderSubject", { when: a.when, business: c.business }),
      ...render({
        lang: c.lang,
        preheader: c.t("email.reminderPre", { service: a.serviceName, business: c.business }),
        title: c.t("email.reminderTitle"),
        intro: c.t("email.reminderIntro", { name: c.name, business: c.business }),
        details: [...c.details, ...(pay ? [{ label: c.t("email.payOnSite"), value: pay }] : [])],
        join: c.join,
        cta: { label: c.t("email.seeOrCancelShort"), url: a.manageUrl },
        quote: customMessage || undefined,
        note: c.t("email.reminderNote"),
        footer: c.footer,
      }),
    };
  },

  /** Retard annoncé (minutes > 0), ou retour à l'heure (0). */
  runningLate(a: AppointmentInfo, p: { minutes: number; from: string; to: string }) {
    const c = customer(a), v = { name: c.name, business: c.business, n: p.minutes, from: p.from, to: p.to };
    return {
      subject: c.t(p.minutes ? "email.lateSubject" : "email.onTimeSubject", v),
      ...render({
        lang: c.lang,
        preheader: p.minutes ? `${p.from} → ${p.to}` : p.from,
        title: c.t(p.minutes ? "email.lateTitle" : "email.onTimeTitle"),
        intro: c.t(p.minutes ? "email.lateText" : "email.onTimeText", v),
        cta: { label: c.t("email.seeAppointment"), url: a.manageUrl },
        note: p.minutes ? c.t("email.lateNote") : undefined,
        footer: c.footer,
      }),
    };
  },

  proNewBooking(a: AppointmentInfo & { pending: boolean; customerEmail: string | null; customerPhone: string | null }, appUrl: string) {
    return {
      subject: `${a.pending ? "Nouvelle demande" : "Nouveau rendez-vous"} : ${a.customerName}, ${a.when}`,
      ...render({
        preheader: `${a.serviceName} — réservé en ligne`,
        title: a.pending ? "Nouvelle demande à confirmer" : "Nouveau rendez-vous en ligne",
        intro: `${a.customerName} a ${a.pending ? "demandé" : "réservé"} un rendez-vous en ligne.`,
        details: [
          ...apptDetails(a).filter((d) => d.label !== "Adresse" && d.label !== "Lieu"),
          ...(a.customerPhone ? [{ label: "Téléphone", value: a.customerPhone }] : []),
          ...(a.customerEmail ? [{ label: "Email", value: a.customerEmail }] : []),
        ],
        cta: { label: a.pending ? "Confirmer ou refuser" : "Ouvrir l'agenda", url: appUrl },
        footer: `Branshee — ${a.businessName}`,
      }),
    };
  },

  proCancelled(a: AppointmentInfo, appUrl: string) {
    return {
      subject: `Annulation : ${a.customerName}, ${a.when}`,
      ...render({
        preheader: `${a.serviceName} — créneau libéré`,
        title: "Un client a annulé",
        intro: `${a.customerName} a annulé son rendez-vous. Le créneau est de nouveau disponible en ligne.`,
        details: apptDetails(a).filter((d) => d.label !== "Adresse" && d.label !== "Lieu"),
        cta: { label: "Ouvrir l'agenda", url: appUrl },
        footer: `Branshee — ${a.businessName}`,
      }),
    };
  },

  passwordResetCode(name: string, code: string) {
    return {
      subject: `${code} est votre code Branshee`,
      ...render({
        preheader: "Code de réinitialisation du mot de passe",
        title: "Réinitialiser votre mot de passe",
        intro: `Bonjour ${firstName(name)}, voici votre code pour choisir un nouveau mot de passe. Il est valable 15 minutes.`,
        details: [{ label: "Votre code", value: code }],
        note: "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet e-mail : votre mot de passe ne change pas.",
        footer: "Branshee",
      }),
    };
  },

  /** Code à 6 chiffres : vérification d'e-mail, changement d'e-mail, suppression de compte… */
  verificationCode(name: string, code: string, purpose: "email_verification" | "email_change" | "account_deletion" | "admin_ip") {
    const t = {
      email_verification: { title: "Confirmez votre adresse e-mail", intro: "voici votre code pour confirmer votre adresse e-mail.", note: "Vous n'avez pas créé de compte Branshee ? Ignorez cet e-mail." },
      email_change: { title: "Confirmez votre nouvelle adresse", intro: "voici votre code pour confirmer votre nouvelle adresse e-mail.", note: "Vous n'avez rien demandé ? Ignorez cet e-mail : votre adresse ne change pas." },
      account_deletion: { title: "Suppression de votre compte", intro: "voici votre code pour confirmer la suppression définitive de votre compte.", note: "Vous n'avez rien demandé ? Ignorez cet e-mail et changez votre mot de passe." },
      admin_ip: { title: "Nouvel accès à l'administration", intro: "voici votre code pour ouvrir l'administration depuis une nouvelle adresse internet.", note: "Ce n'est pas vous ? Quelqu'un connaît votre mot de passe : changez-le tout de suite et ne donnez ce code à personne." },
    }[purpose];
    return {
      subject: `${code} est votre code Branshee`,
      ...render({
        preheader: t.title,
        title: t.title,
        intro: `Bonjour ${firstName(name)}, ${t.intro} Il est valable 15 minutes.`,
        details: [{ label: "Votre code", value: code }],
        note: t.note,
        footer: "Branshee",
      }),
    };
  },

  proRescheduledByCustomer(a: AppointmentInfo, previousWhen: string, appUrl: string) {
    return {
      subject: `Rendez-vous déplacé par le client : ${a.customerName}, ${a.when}`,
      ...render({
        preheader: `Avant : ${previousWhen}`,
        title: "Un client a déplacé son rendez-vous",
        intro: `${a.customerName} a déplacé son rendez-vous. Votre agenda est déjà à jour.`,
        details: [{ label: "Avant", value: previousWhen }, { label: "Après", value: a.when }, ...apptDetails(a).filter((d) => d.label !== "Adresse" && d.label !== "Date")],
        cta: { label: "Ouvrir l'agenda", url: appUrl },
        footer: `Branshee — ${a.businessName}`,
      }),
    };
  },

  teamInvitation(p: { businessName: string; inviterName: string; url: string; hasAccount: boolean }) {
    return {
      subject: `${p.inviterName} vous invite à rejoindre ${p.businessName} sur Branshee`,
      ...render({
        preheader: `Rejoignez l'équipe de ${p.businessName}`,
        title: `Rejoignez ${p.businessName}`,
        intro: `${p.inviterName} vous invite à rejoindre l'équipe de ${p.businessName} sur Branshee : agenda, clients et rendez-vous partagés.`,
        cta: { label: p.hasAccount ? "Voir l'invitation" : "Créer mon compte", url: p.url },
        note: "Vous ne connaissez pas cet établissement ? Ignorez simplement cet e-mail.",
        footer: "Branshee",
      }),
    };
  },

  projectInvite(p: { inviter: string; project: string; businessName: string; url: string }) {
    return {
      subject: `${p.inviter} vous invite sur le projet « ${p.project} »`,
      ...render({
        preheader: "Suivez les tâches et partagez des fichiers, gratuitement",
        title: `${p.inviter} vous invite sur un projet`,
        intro: `${p.inviter} (${p.businessName}) souhaite travailler avec vous sur « ${p.project} ». Vous y verrez les tâches, vous pourrez en ajouter et partager des fichiers. C'est gratuit.\n\nCette invitation est valable 14 jours, pour une seule personne.`,
        cta: { label: "Voir l'invitation", url: p.url },
        note: "Vous ne connaissez pas cette personne ? Ignorez simplement cet e-mail.",
        footer: "Branshee",
      }),
    };
  },

  joinRequest(p: { businessName: string; requesterName: string; url: string }) {
    return {
      subject: `${p.requesterName} demande à rejoindre ${p.businessName}`,
      ...render({
        preheader: "Nouvelle demande pour rejoindre votre équipe",
        title: "Demande pour rejoindre votre équipe",
        intro: `${p.requesterName} souhaite rejoindre ${p.businessName} sur Branshee. Acceptez ou refusez depuis la page Équipe.`,
        cta: { label: "Voir la demande", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  joinAccepted(p: { businessName: string; url: string }) {
    return {
      subject: `${p.businessName} a accepté votre demande`,
      ...render({
        preheader: "Vous faites partie de l'équipe",
        title: `Bienvenue chez ${p.businessName}`,
        intro: `Votre demande pour rejoindre ${p.businessName} est acceptée. Vous pouvez ouvrir son espace dès maintenant.`,
        cta: { label: "Ouvrir l'espace", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  supportNewMessage(p: { from: string; email: string; body: string; url: string }) {
    return {
      subject: `Support : nouveau message de ${p.from}`,
      ...render({
        preheader: p.body.slice(0, 90),
        title: "Nouveau message au support",
        intro: `${p.from} (${p.email}) a écrit :`,
        details: [{ label: "Message", value: p.body.slice(0, 1500) }],
        cta: { label: "Répondre", url: p.url },
        footer: "Branshee — support",
      }),
    };
  },

  supportReply(p: { name: string; body: string; url: string }) {
    return {
      subject: "L'équipe Branshee vous a répondu",
      ...render({
        preheader: p.body.slice(0, 90),
        title: `Bonjour ${p.name},`,
        intro: "L'équipe Branshee a répondu à votre message :",
        details: [{ label: "Réponse", value: p.body.slice(0, 1500) }],
        cta: { label: "Voir la conversation", url: p.url },
        footer: "Branshee — support",
      }),
    };
  },

  welcomePro(p: { name: string; businessName: string; url: string }) {
    return {
      subject: "Bienvenue sur Branshee — configurez votre agenda",
      ...render({
        preheader: "Votre agenda en ligne est prêt à être configuré",
        title: `Bienvenue, ${p.name} !`,
        intro: `${p.businessName} est créé. En quelques minutes, vos clients pourront réserver en ligne 24 h/24 :`,
        details: [
          { label: "1. Vos horaires", value: "Les jours et heures où l'on peut réserver" },
          { label: "2. Vos prestations", value: "Ce que vos clients réservent, avec durée et prix" },
          { label: "3. Votre lien", value: "À partager sur Google, Instagram, WhatsApp…" },
        ],
        cta: { label: "Configurer mon agenda", url: p.url },
        note: "Une question ? Répondez simplement à cet e-mail ou écrivez-nous depuis « Aide et support » : un humain vous répond.",
        footer: "Branshee",
      }),
    };
  },

  onboardingNudge(p: { name: string; steps: { title: string; desc: string }[]; stage: 1 | 2; url: string }) {
    const one = p.steps.length === 1;
    return {
      subject: one ? "Il ne reste qu'une étape pour lancer votre agenda Branshee" : "Votre agenda Branshee est presque prêt",
      ...render({
        preheader: "Encore quelques étapes et vos clients pourront réserver en ligne",
        title: p.stage === 2 ? `${p.name}, besoin d'aide pour terminer ?` : `Vous y êtes presque, ${p.name}`,
        intro: `Vous avez créé votre compte Branshee, bravo ! Il vous reste ${one ? "une étape" : `${p.steps.length} étapes`} pour que vos clients puissent réserver en ligne :`,
        details: p.steps.map((s) => ({ label: s.title, value: s.desc })),
        cta: { label: "Terminer la configuration", url: p.url },
        note: "Besoin d'aide ? Cliquez sur « Assistance », en bas à droite de votre espace : nous vous aiderons immédiatement.",
        footer: "Branshee",
      }),
    };
  },

  /** Troisième relance, personnelle : une vraie personne propose son aide (on peut répondre à l'e-mail). */
  helpOffer(p: { name: string; url: string; importUrl: string; steps: { title: string; desc: string }[] }) {
    return {
      subject: `${p.name}, je peux vous aider à configurer votre compte ?`,
      ...render({
        preheader: "Répondez simplement à cet e-mail : nous le ferons ensemble",
        title: `Bonjour ${p.name},`,
        intro: "Je suis Quentin, le fondateur de Skydev. J'ai vu que vous aviez créé votre compte, mais que votre espace n'était pas encore prêt. Il s'agit souvent d'une question de temps ou d'un simple détail : je peux vous aider, gratuitement.",
        details: [
          ...p.steps.slice(0, 3).map((s) => ({ label: s.title, value: s.desc })),
          { label: "Vos prestations sont ailleurs ?", value: "Faites des captures d'écran de votre ancienne page : Skydev les recrée automatiquement, avec les prix et les durées." },
        ],
        cta: { label: "Reprendre où j'en étais", url: p.url },
        note: "Répondez simplement à cet e-mail (ou dites-moi quand vous appeler) : je vous répondrai personnellement et nous configurerons votre espace ensemble, en 10 minutes.",
        footer: "Quentin, Skydev",
      }),
    };
  },

  createBusinessNudge(p: { name: string; url: string }) {
    return {
      subject: "Créez votre page de réservation Branshee en 1 minute",
      ...render({
        preheader: "Votre compte est prêt, il ne manque que votre établissement",
        title: `Bonjour ${p.name},`,
        intro: "Votre compte Branshee est prêt, mais vous n'avez pas encore créé votre établissement. Une minute suffit : nom, métier, ville, et votre page de réservation est en ligne.",
        cta: { label: "Créer mon établissement", url: p.url },
        note: "Vous utilisez Branshee seulement pour réserver chez un professionnel ? Ignorez cet e-mail, il n'y en aura pas d'autre.",
        footer: "Branshee",
      }),
    };
  },

  grantExpiry(p: { name: string; businessName: string; daysLeft: number; until: string; bookings30: number; url: string; trial?: boolean }) {
    const what = p.trial ? "Votre essai gratuit Branshee" : "Votre accès complet Branshee";
    return {
      subject: p.daysLeft <= 1 ? `${what} se termine demain` : `${what} se termine dans ${p.daysLeft} jours`,
      ...render({
        preheader: p.trial ? `Fin de l'essai le ${p.until}` : `Fin de l'accès offert le ${p.until}`,
        title: `Bonjour ${p.name},`,
        intro: p.trial
          ? `L'essai gratuit du forfait Pro pour ${p.businessName} se termine le ${p.until}. Pour que vos clients puissent continuer à réserver en ligne, choisissez un forfait : sans engagement, résiliable en un clic. Sinon, votre page de réservation sera fermée (vos rendez-vous et votre fichier restent consultables, rien n'est supprimé).`
          : `L'accès complet offert à ${p.businessName} se termine le ${p.until}. Pour que vos clients puissent continuer à réserver en ligne, choisissez un forfait. Sinon, votre page de réservation sera fermée (rien n'est supprimé).`,
        details: [{ label: "Réservations ces 30 derniers jours", value: String(p.bookings30) }],
        cta: { label: "Choisir mon forfait", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  trialStarted(p: { name: string; businessName: string; until: string; url: string }) {
    return {
      subject: "Branshee fait peau neuve : 30 jours du forfait Pro offerts",
      ...render({
        preheader: `Tout le forfait Pro offert jusqu'au ${p.until}`,
        title: `Bonjour ${p.name},`,
        intro: `Branshee passe à une nouvelle version, plus rapide et plus complète. Pour la découvrir, ${p.businessName} profite du forfait Pro offert pendant 30 jours, jusqu'au ${p.until} : rappels automatiques par e-mail et WhatsApp, réservations illimitées, personnalisation de votre page. Votre page et vos rendez-vous sont repris tels quels.`,
        details: [
          { label: "Essai gratuit", value: `jusqu'au ${p.until}` },
          { label: "Ensuite", value: "Pro à 23 €/mois TVAC, sans engagement" },
        ],
        cta: { label: "Découvrir les forfaits", url: p.url },
        note: "Le forfait gratuit disparaît : à la fin de l'essai, la réservation en ligne reste ouverte seulement avec un abonnement. Nous vous préviendrons 7 jours et 1 jour avant.",
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  planEnded(p: { name: string; businessName: string; url: string; trial: boolean }) {
    return {
      subject: "Votre réservation en ligne Branshee est fermée",
      ...render({
        preheader: "Choisissez un forfait pour la rouvrir en un clic",
        title: `Bonjour ${p.name},`,
        intro: `${p.trial ? "L'essai gratuit" : "L'accès offert"} de ${p.businessName} est terminé : vos clients ne peuvent plus réserver en ligne pour le moment. Vos rendez-vous, votre fichier et vos réglages sont conservés. Choisissez un forfait et votre page rouvre immédiatement.`,
        cta: { label: "Rouvrir ma réservation en ligne", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  autoConfirmLimit(p: { businessName: string; max: number; url: string }) {
    return {
      subject: "Limite mensuelle atteinte : les réservations passent en demande",
      ...render({
        preheader: "Vos prochaines réservations en ligne seront à confirmer",
        title: "Limite mensuelle atteinte",
        intro: `${p.businessName} a reçu ${p.max} réservations confirmées automatiquement ce mois-ci, le maximum du forfait gratuit. Vos clients peuvent toujours réserver : les prochaines demandes arrivent « à confirmer » dans votre espace jusqu'au début du mois prochain.`,
        cta: { label: "Passer au forfait Pro", url: p.url },
        note: "Avec le forfait Pro, toutes les réservations sont confirmées automatiquement et les rappels sont envoyés automatiquement.",
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Congés : nouvelle demande, pour le responsable. */
  leaveRequested(p: { businessName: string; name: string; kind: string; when: string; days: string; note: string | null; url: string }) {
    return {
      subject: `Demande de ${p.kind.toLowerCase()} : ${p.name}`,
      ...render({
        preheader: `${p.name} demande ${p.when}`,
        title: "Nouvelle demande d'absence",
        intro: `${p.name} demande un ${p.kind.toLowerCase()} ${p.when} (${p.days}).`,
        details: p.note ? [{ label: "Message", value: p.note }] : undefined,
        cta: { label: "Valider ou refuser", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Congés : réponse du responsable, pour l'employé. */
  leaveDecided(p: { businessName: string; name: string; kind: string; when: string; approved: boolean; note: string | null; url: string }) {
    return {
      subject: `${p.kind} ${p.approved ? "validé" : "refusé"} ${p.when}`,
      ...render({
        preheader: p.approved ? "Votre demande est validée" : "Votre demande est refusée",
        title: p.approved ? "Demande validée" : "Demande refusée",
        intro: `Bonjour ${p.name}, votre demande de ${p.kind.toLowerCase()} ${p.when} a été ${p.approved ? "validée" : "refusée"}.`,
        details: p.note ? [{ label: "Message du responsable", value: p.note }] : undefined,
        cta: { label: "Voir mes congés", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Ventes : relances du jour et en retard, pour le responsable des pistes. */
  salesFollowUps(p: { businessName: string; name: string; items: { title: string; detail: string; late: boolean }[]; more: number; url: string }) {
    const n = p.items.length + p.more;
    return {
      subject: `${n} relance${n > 1 ? "s" : ""} à faire aujourd'hui`,
      ...render({
        preheader: p.items.map((i) => i.title).slice(0, 3).join(", "),
        title: "Vos relances du jour",
        intro: `Bonjour ${p.name}, voici les personnes à relancer aujourd'hui.`,
        details: [...p.items.map((i) => ({ label: i.late ? "En retard" : "Aujourd'hui", value: [i.title, i.detail].filter(Boolean).join(" — ") })), ...(p.more ? [{ label: "Et encore", value: `${p.more} autre${p.more > 1 ? "s" : ""}` }] : [])],
        cta: { label: "Voir mes relances", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Avis Google : demande envoyée au client (même lien pour tous : pas de tri des clients mécontents). */
  reviewRequest(p: { businessName: string; name: string | null; message: string; url: string; googleUrl: string }) {
    return {
      subject: `Votre avis sur ${p.businessName} ?`,
      ...render({
        preheader: "Une minute pour nous aider",
        title: `Votre avis compte`,
        intro: `${p.name ? `Bonjour ${p.name}, ` : "Bonjour, "}${p.message}`,
        cta: { label: "Donner mon avis sur Google", url: p.googleUrl },
        note: `Une remarque à nous faire en privé ? Écrivez-nous ici : ${p.url}`,
        footer: `${p.businessName}`,
      }),
    };
  },

  /** Avis Google : remarque privée d'un client, pour le responsable. */
  reviewFeedback(p: { businessName: string; name: string | null; rating: number; text: string; url: string }) {
    return {
      subject: `Remarque d'un client : ${p.rating}/5`,
      ...render({
        preheader: p.text.slice(0, 90),
        title: "Un client vous a écrit",
        intro: `${p.name ?? "Un client"} a laissé une remarque privée (note ${p.rating}/5).`,
        details: [{ label: "Message", value: p.text }],
        cta: { label: "Voir les remarques", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Stock : produits passés sous leur seuil d'alerte. */
  lowStock(p: { businessName: string; items: { name: string; qty: number; min: number }[]; more: number; url: string }) {
    const n = p.items.length + p.more;
    return {
      subject: `Stock bas : ${n} produit${n > 1 ? "s" : ""} à recommander`,
      ...render({
        preheader: p.items.map((i) => i.name).slice(0, 3).join(", "),
        title: "Produits à recommander",
        intro: `Ces produits sont passés sous leur seuil d'alerte.`,
        details: [...p.items.map((i) => ({ label: i.name, value: `${i.qty} en stock (seuil ${i.min})` })), ...(p.more ? [{ label: "Et encore", value: `${p.more} autre${p.more > 1 ? "s" : ""}` }] : [])],
        cta: { label: "Voir le stock", url: p.url },
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },

  /** Signature : devis à signer en ligne, pour le client. */
  /** App Tâches : une tâche vous est confiée. */
  todoAssigned(p: { from: string; title: string; due: string | null; url: string; business: string }) {
    return {
      subject: `${p.from} vous a confié une tâche`,
      ...render({ preheader: p.title, title: "Nouvelle tâche pour vous", intro: `${p.from} vous a confié une tâche dans ${p.business}.`, quote: p.title, details: p.due ? [{ label: "Échéance", value: new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${p.due}T12:00:00Z`)) }] : undefined, cta: { label: "Voir mes tâches", url: p.url }, footer: p.business }),
    };
  },
  /** Sur mesure : nouvelle demande ou réponse d'un client (pour l'équipe Skydev). */
  customRequestAdmin(p: { business: string; title: string; text: string; event: string; url: string }) {
    return {
      subject: `Sur mesure · ${p.event} · ${p.business}`,
      ...render({ preheader: p.title, title: p.event, intro: `${p.business} : « ${p.title} »`, quote: p.text.slice(0, 2000), cta: { label: "Ouvrir la demande", url: p.url }, footer: "Skydev" }),
    };
  },
  /** Sur mesure : réponse de Skydev au client (prix proposé, avancement, livraison). */
  customRequestUpdate(p: { title: string; status: string; reply: string | null; price: string | null; url: string }) {
    return {
      subject: `Votre demande sur mesure : ${p.status}`,
      ...render({ preheader: p.title, title: p.status, intro: `Votre demande « ${p.title} » a avancé.`, quote: p.reply ?? undefined, details: p.price ? [{ label: "Prix proposé", value: p.price }] : undefined, cta: { label: "Voir ma demande", url: p.url }, footer: "Skydev" }),
    };
  },
  /** Facture envoyée au client depuis Skydev (lien pour la voir, la télécharger et la payer). */
  invoiceSent(p: { sellerName: string; number: string; amount: string; due: string | null; url: string; credit: boolean }) {
    return {
      subject: `${p.credit ? "Note de crédit" : "Facture"} ${p.number} de ${p.sellerName}`,
      ...render({
        preheader: `${p.credit ? "Note de crédit" : "Facture"} ${p.number} · ${p.amount}`,
        title: p.credit ? "Votre note de crédit" : "Votre facture",
        intro: p.credit ? `${p.sellerName} vous envoie la note de crédit ${p.number} (${p.amount} TVAC).` : `${p.sellerName} vous envoie la facture ${p.number} (${p.amount} TVAC). Vous pouvez la consulter, la télécharger en PDF et la payer en scannant le QR code avec votre application bancaire.`,
        details: p.due && !p.credit ? [{ label: "À payer avant le", value: p.due }] : undefined,
        cta: { label: p.credit ? "Voir la note de crédit" : "Voir et payer la facture", url: p.url },
        footer: p.sellerName,
      }),
    };
  },
  /** Parrainage : un filleul a payé, le parrain gagne un mois. */
  referralEarned(p: { firstName: string; friend: string; url: string; brand: string }) {
    return {
      subject: `Vous avez gagné 1 mois offert sur ${p.brand}`,
      ...render({
        preheader: `${p.friend} s'est abonné grâce à vous`,
        title: "1 mois offert pour vous",
        intro: `Bonjour ${p.firstName},\n\n${p.friend} s'est abonné à ${p.brand} grâce à votre invitation. Merci ! Vous gagnez 1 mois d'abonnement offert (29 €, déduits de votre prochaine facture) : activez-le en un clic depuis votre page Parrainage.\n\nChaque pro que vous invitez et qui s'abonne vous rapporte 1 mois de plus.`,
        cta: { label: "Utiliser mon mois offert", url: p.url },
        footer: p.brand,
      }),
    };
  },
  /** Relance automatique d'une facture échue (ton courtois, de plus en plus net). */
  invoiceReminder(p: { sellerName: string; number: string; amount: string; due: string; url: string; nth: number }) {
    const intro =
      p.nth === 1
        ? `Sauf erreur de notre part, la facture ${p.number} de ${p.amount}, échue le ${p.due}, n'a pas encore été réglée. C'est peut-être un simple oubli : vous pouvez la payer en quelques secondes avec le QR code.`
        : `Malgré notre précédent rappel, la facture ${p.number} de ${p.amount}, échue le ${p.due}, reste impayée. Merci de procéder au paiement dès que possible ou de nous contacter en répondant à cet e-mail.`;
    return {
      subject: `${p.nth === 1 ? "Rappel" : `Rappel n° ${p.nth}`} : facture ${p.number} de ${p.sellerName}`,
      ...render({ preheader: `Facture ${p.number} · ${p.amount} · échue le ${p.due}`, title: "Rappel de paiement", intro: `${intro}\n\nSi le paiement a été fait entre-temps, merci de ne pas tenir compte de ce message.`, cta: { label: "Voir et payer la facture", url: p.url }, footer: p.sellerName }),
    };
  },
  signRequest(p: { sellerName: string; number: string; amount: string; url: string; validUntil: string | null }) {
    return {
      subject: `Devis ${p.number} de ${p.sellerName} à signer`,
      ...render({
        preheader: `Devis ${p.number} · ${p.amount}`,
        title: "Votre devis à signer",
        intro: `${p.sellerName} vous envoie le devis ${p.number} (${p.amount} TVAC). Lisez-le et signez-le en ligne, en une minute, depuis votre téléphone ou votre ordinateur.`,
        details: p.validUntil ? [{ label: "Valable jusqu'au", value: new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${p.validUntil}T12:00:00Z`)) }] : undefined,
        cta: { label: "Lire et signer le devis", url: p.url },
        footer: p.sellerName,
      }),
    };
  },

  signConfirm(p: { sellerName: string; number: string; url: string }) {
    return {
      subject: `Devis ${p.number} signé`,
      ...render({ preheader: "Votre copie du devis signé", title: "Devis signé, merci !", intro: `Vous avez signé le devis ${p.number} de ${p.sellerName}. Gardez ce lien : il montre le devis et votre signature.`, cta: { label: "Voir le devis signé", url: p.url }, footer: p.sellerName }),
    };
  },

  quoteSigned(p: { number: string; signer: string; amount: string; url: string; businessName: string }) {
    return {
      subject: `Devis ${p.number} signé par ${p.signer}`,
      ...render({ preheader: `${p.amount} · bon pour accord`, title: "Votre devis est signé", intro: `${p.signer} a signé le devis ${p.number} (${p.amount} TVAC). Il est passé en « accepté » : vous pouvez le transformer en facture.`, cta: { label: "Voir le devis", url: p.url }, footer: `Branshee — ${p.businessName}` }),
    };
  },

  quoteDeclined(p: { number: string; reason: string | null; url: string; businessName: string }) {
    return {
      subject: `Devis ${p.number} refusé par le client`,
      ...render({ preheader: p.reason ?? "Sans message", title: "Devis refusé", intro: `Votre client a refusé le devis ${p.number} en ligne.`, details: p.reason ? [{ label: "Son message", value: p.reason }] : undefined, cta: { label: "Voir le devis", url: p.url }, footer: `Branshee — ${p.businessName}` }),
    };
  },

  /** Interventions : rapport envoyé au client après signature sur place. */
  interventionReport(p: { sellerName: string; number: number; title: string; report: string | null; signer: string }) {
    return {
      subject: `Rapport d'intervention n° ${p.number} — ${p.sellerName}`,
      ...render({
        preheader: p.title,
        title: "Rapport d'intervention",
        intro: `Voici le rapport de l'intervention « ${p.title} », signé sur place par ${p.signer}.`,
        details: p.report ? [{ label: "Travaux réalisés", value: p.report }] : undefined,
        note: "Pour toute question, répondez simplement à cet e-mail.",
        footer: p.sellerName,
      }),
    };
  },

  /** Marketing : campagne d'une entreprise à ses clients (texte simple, lien de désabonnement obligatoire). */
  campaign(p: { businessName: string; subject: string; body: string; unsubscribeUrl: string }) {
    return {
      subject: p.subject,
      ...render({
        preheader: p.body.slice(0, 90),
        title: p.subject,
        intro: p.body,
        note: `Vous recevez cet e-mail car vous êtes client de ${p.businessName}.`,
        unsubscribe: p.unsubscribeUrl,
        footer: p.businessName,
      }),
    };
  },

  /** Fidélité : lien de la carte, envoyé au premier passage. */
  loyaltyWelcome(p: { businessName: string; goal: number; reward: string; url: string; stamps?: number }) {
    const first = !p.stamps || p.stamps <= 1;
    return {
      subject: first ? `Votre carte de fidélité ${p.businessName}` : `Nouveau tampon : ${p.stamps}/${p.goal} chez ${p.businessName}`,
      ...render({ preheader: `${p.goal} passages = ${p.reward}`, title: "Votre carte de fidélité", intro: first ? `Merci pour votre visite ! Vous avez reçu votre premier tampon. Au bout de ${p.goal} passages : ${p.reward}. Gardez ce lien pour suivre vos tampons.` : `Merci pour votre visite ! Vous avez maintenant ${p.stamps} tampon${(p.stamps ?? 0) > 1 ? "s" : ""} sur ${p.goal}. Au bout : ${p.reward}.`, cta: { label: "Voir ma carte", url: p.url }, footer: p.businessName }),
    };
  },

  /** Boutique : confirmation de commande au client. */
  shopOrderConfirm(p: { shopName: string; number: number; total: string; lines: string[]; pay: string; fulfilment: string; url: string }) {
    return {
      subject: `Commande n° ${p.number} — ${p.shopName}`,
      ...render({
        preheader: `Total ${p.total}`,
        title: "Merci pour votre commande !",
        intro: `${p.shopName} a bien reçu votre commande n° ${p.number}. ${p.pay === "online" ? "Le paiement est confirmé." : p.pay === "transfer" ? "Elle sera préparée dès réception de votre virement (détails sur la page de suivi)." : "Vous payerez au retrait."} ${p.fulfilment === "delivery" ? "Elle vous sera livrée." : "Vous serez prévenu quand elle sera prête."}`,
        details: [{ label: "Articles", value: p.lines.join(", ") }, { label: "Total TVAC", value: p.total }],
        cta: { label: "Suivre ma commande", url: p.url },
        footer: p.shopName,
      }),
    };
  },

  /** Livraison : confirmation au client (support durable : articles, total, adresse, vendeur). */
  deliveryConfirm(p: { shopName: string; number: number; total: string; lines: string[]; address: string | null; when: string; pay: string; seller: string; url: string }) {
    return {
      subject: `Commande n° ${p.number} — ${p.shopName}`,
      ...render({
        preheader: `${p.when} · ${p.total}`,
        title: "Votre commande est envoyée",
        intro: `${p.shopName} a bien reçu votre commande n° ${p.number}. Vous pouvez suivre sa préparation en direct.`,
        details: [{ label: "Articles", value: p.lines.join(", ") }, { label: "Total TVAC", value: p.total }, { label: p.address ? "Livraison" : "À emporter", value: p.address ? `${p.address} · ${p.when}` : p.when }, { label: "Paiement", value: p.pay }, { label: "Vendeur", value: p.seller }],
        cta: { label: "Suivre ma commande", url: p.url },
        footer: p.shopName,
      }),
    };
  },
  deliveryRefused(p: { shopName: string; number: number; phone: string | null }) {
    return {
      subject: `Commande n° ${p.number} annulée — ${p.shopName}`,
      ...render({
        preheader: "Votre commande ne sera pas préparée",
        title: "Votre commande est annulée",
        intro: `${p.shopName} ne peut malheureusement pas honorer votre commande n° ${p.number}. Vous n'avez rien à payer.${p.phone ? ` Pour toute question : ${p.phone}.` : ""}`,
        footer: p.shopName,
      }),
    };
  },

  /** Accusé de réception obligatoire d'une rétractation : son contenu, la date et l'heure. */
  shopWithdrawalAck(p: { shopName: string; number: number; when: string; name: string; email: string; items: string; url: string }) {
    return {
      subject: `Rétractation reçue : commande n° ${p.number}`,
      ...render({
        preheader: `Votre déclaration du ${p.when}`,
        title: "Votre rétractation est enregistrée",
        intro: `Vous avez déclaré renoncer à votre commande n° ${p.number} chez ${p.shopName}. Conservez cet e-mail : il prouve la date de votre déclaration. ${p.shopName} vous contactera pour le retour et le remboursement.`,
        details: [{ label: "Déclaration", value: `Je renonce au contrat de la commande n° ${p.number}.` }, { label: "Date et heure", value: p.when }, { label: "Nom", value: p.name }, { label: "E-mail", value: p.email }, { label: "Produits", value: p.items }],
        cta: { label: "Voir ma commande", url: p.url },
        footer: p.shopName,
      }),
    };
  },

  shopWithdrawalNew(p: { shopName: string; number: number; when: string; name: string; email: string; items: string; url: string }) {
    return {
      subject: `Rétractation : commande n° ${p.number}`,
      ...render({
        preheader: `${p.name} renonce à son achat`,
        title: "Un client renonce à son achat",
        intro: `${p.name} a déclaré le ${p.when} renoncer à la commande n° ${p.number}. Un accusé de réception lui a été envoyé. Remboursez-le dans les 14 jours, au plus tard après avoir récupéré les produits. Si une exception s'applique (denrées périssables, produit personnalisé), expliquez-lui pourquoi.`,
        details: [{ label: "Client", value: `${p.name}, ${p.email}` }, { label: "Produits", value: p.items }],
        cta: { label: "Voir la commande", url: p.url },
        footer: p.shopName,
      }),
    };
  },

  shopOrderNew(p: { shopName: string; number: number; total: string; name: string; url: string }) {
    return {
      subject: `Nouvelle commande n° ${p.number} (${p.total})`,
      ...render({ preheader: p.name, title: "Nouvelle commande en ligne", intro: `${p.name} vient de commander sur votre boutique (${p.total}).`, cta: { label: "Voir la commande", url: p.url }, footer: `Branshee — ${p.shopName}` }),
    };
  },

  shopOrderStatus(p: { shopName: string; number: number; status: string; url: string }) {
    return {
      subject: `Commande n° ${p.number} : ${p.status.toLowerCase()}`,
      ...render({ preheader: p.status, title: `Commande n° ${p.number}`, intro: p.status === "Prête" ? `Votre commande est prête : vous pouvez venir la chercher chez ${p.shopName}.` : p.status === "Expédiée" ? `Votre commande est en route.` : `Statut de votre commande : ${p.status.toLowerCase()}.`, cta: { label: "Suivre ma commande", url: p.url }, footer: p.shopName }),
    };
  },

  /** Alerte interne à l'équipe Skydev (option activée, à configurer avec le client). */
  skydevTeamAlert(p: { subject: string; title: string; intro: string; details: { label: string; value: string }[]; note?: string | null }) {
    return {
      subject: `[Skydev] ${p.subject}`,
      ...render({ preheader: p.intro.slice(0, 90), title: p.title, intro: p.intro, details: p.details, note: p.note === undefined ? "Répondez directement à cet e-mail pour écrire au client." : (p.note ?? undefined), footer: "Skydev — alerte interne" }),
    };
  },
  contactMessage(p: { name: string; email: string; subject: string; message: string }) {
    return {
      subject: `[Contact Branshee] ${p.subject}`,
      ...render({
        preheader: p.message.slice(0, 90),
        title: "Message depuis le formulaire de contact",
        intro: `${p.name} (${p.email}) a écrit :`,
        details: [{ label: "Sujet", value: p.subject }, { label: "Message", value: p.message }],
        note: "Répondez directement à cet e-mail pour lui écrire.",
        footer: "Branshee — formulaire de contact",
      }),
    };
  },

  siteContact(p: { businessName: string; name: string; email: string; message: string }) {
    return {
      subject: `Message depuis votre site — ${p.businessName}`,
      ...render({
        preheader: p.message.slice(0, 90),
        title: "Nouveau message depuis votre site",
        intro: `${p.name} (${p.email}) vous a écrit depuis le formulaire de contact de votre site :`,
        details: [{ label: "Message", value: p.message }],
        note: "Répondez directement à cet e-mail pour lui écrire.",
        footer: `Branshee — ${p.businessName}`,
      }),
    };
  },
  /** Le pro a partagé une note ou un fichier dans l'espace client : rien du contenu dans l'e-mail (peut être une donnée de santé). */
  clientShare(p: { businessName: string; name: string | null; url: string }) {
    return {
      subject: `${p.businessName} a partagé un document avec vous`,
      ...render({
        preheader: "À retrouver dans votre espace client.",
        title: "Nouveau document pour vous",
        intro: `${p.name ? `Bonjour ${p.name}, ` : ""}${p.businessName} a ajouté une note ou un fichier pour vous dans votre espace client. Par discrétion, son contenu n'est pas recopié dans cet e-mail.`,
        cta: { label: "Ouvrir mon espace", url: p.url },
        footer: p.businessName,
      }),
    };
  },
};
