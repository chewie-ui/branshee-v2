import "server-only";
import { randomBytes } from "node:crypto";
import { TZDate } from "@date-fns/tz";
import { addDays, startOfWeek } from "date-fns";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments, bookingPageSettings, demoVisits, businessPlans, exerciseDays, exercisePlans, exerciseTemplates, businesses, customerNotes, customers, invoiceSettings, loyaltyCards, loyaltySettings, notificationSettings,
  products, salesDocuments, serviceHours, serviceMembers, services, sessions, todoLists, todoTasks, users,
} from "@/db/schema";
import { encrypt } from "@/lib/field-crypto";
import { blankPlan, type DayContent, type PlanContent } from "@/lib/exercises";
import { formatNumber, structComm } from "@/lib/invoicing";
import { hashPassword } from "@/server/auth/password";
import { createBusiness } from "@/server/business";
import { seal } from "@/server/exercises";
import type { BookingTheme } from "@/db/schema";
import { parseDurationMin, parsePriceCents, vibeFor } from "@/lib/prospect-pages";
import { PROFESSIONS, professionKey } from "@/lib/professions";
import { DEMO_DOMAIN, REVIEW_EMAIL, reviewRefreshDue } from "@/lib/review-account";

/** Démo à l'image d'un prospect (page Propositions) : son nom, son métier, sa ville, ses prestations. */
export type DemoProfile = { name: string; sector: string | null; city: string | null; contactName: string | null; accent: string; kind: string; items: { name: string; detail?: string; price?: string }[] };

/**
 * Démo publique de Skydev (skydev.be/demo) : chaque visiteur reçoit sa propre copie d'un cabinet fictif,
 * qu'il peut modifier librement (créer une facture, un rendez-vous…). Rien ne sort : aucun e-mail ni SMS
 * n'est envoyé par une entreprise de démo. Chaque copie est effacée après quelques heures.
 */
const TZ = "Europe/Brussels";
export const DEMO_HOURS = 3;

/** Nouvelle copie de démo pour un visiteur : compte + entreprise remplie. */
export async function createDemoSandbox(profile?: DemoProfile, visit?: { source: string; userAgent: string | null }) {
  // Mot de passe aléatoire jamais communiqué : on n'entre dans une démo que par skydev.be/demo.
  const [u] = await db.insert(users).values({ email: `visiteur-${randomBytes(6).toString("hex")}@${DEMO_DOMAIN}`, fullName: profile?.contactName?.trim() || "Visiteur", passwordHash: await hashPassword(randomBytes(24).toString("base64url")), emailVerifiedAt: new Date(), isDemo: true, signupIntent: "pro" }).returning({ id: users.id });
  const businessId = await seed(u!.id, profile);
  if (visit) await db.insert(demoVisits).values({ userId: u!.id, source: visit.source, device: /Mobi|Android|iPhone/i.test(visit.userAgent ?? "") ? "mobile" : "ordinateur" }).catch(() => {});
  return { userId: u!.id, businessId };
}

/** Toutes les 15 minutes : les copies de démo de plus de quelques heures sont effacées (avec leurs sessions). */
export async function cleanupDemos() {
  const limit = new Date(Date.now() - DEMO_HOURS * 3600_000);
  const old = await db.select({ id: users.id }).from(users).where(and(eq(users.isDemo, true), lt(users.createdAt, limit))).limit(200);
  if (!old.length) return 0;
  const ids = old.map((u) => u.id);
  await db.delete(businesses).where(and(eq(businesses.isDemo, true), inArray(businesses.ownerId, ids)));
  await db.delete(users).where(and(eq(users.isDemo, true), inArray(users.id, ids)));
  return ids.length;
}

/* ── Compte permanent pour le contrôle de l'application par Apple (le compte reste, son salon est refait chaque jour) ── */

const REVIEW: DemoProfile = {
  name: "Salon Éclat", sector: "Coiffeur / Coiffeuse", city: "Wavre", contactName: "Camille Laurent", accent: "#7c3aed", kind: "rdv",
  items: [
    { name: "Coupe femme", detail: "45 min", price: "42 €" }, { name: "Coupe homme", detail: "30 min", price: "26 €" }, { name: "Couleur", detail: "60 min", price: "68 €" },
    { name: "Brushing", detail: "30 min", price: "28 €" }, { name: "Coupe enfant", detail: "30 min", price: "18 €" },
  ],
};
const reviewUser = async () => (await db.select({ id: users.id }).from(users).where(eq(users.email, REVIEW_EMAIL)))[0] ?? null;

export async function reviewStatus() {
  const u = await reviewUser();
  const [b] = u ? await db.select({ at: businesses.createdAt }).from(businesses).where(and(eq(businesses.ownerId, u.id), eq(businesses.isDemo, true))) : [];
  return { ready: !!u, seededAt: b?.at ?? null };
}

/** Crée le compte ou change son mot de passe (toutes les connexions ouvertes sont fermées). */
export async function setReviewPassword(password: string) {
  const passwordHash = await hashPassword(password), u = await reviewUser();
  if (u) {
    await db.update(users).set({ passwordHash, twoFactorSecret: null, disabledAt: null, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, u.id));
    await db.delete(sessions).where(eq(sessions.userId, u.id));
  } else await db.insert(users).values({ email: REVIEW_EMAIL, fullName: REVIEW.contactName!, passwordHash, emailVerifiedAt: new Date(), signupIntent: "pro", emailNotifications: false });
  await refreshReviewDemo();
}

/** Appelée toutes les 15 minutes : refait le salon quand c'est l'heure (rendez-vous du jour, traces des essais effacées). */
export async function refreshReviewDemo(force = false) {
  const u = await reviewUser();
  if (!u) return false;
  const now = new Date(), { seededAt } = await reviewStatus();
  if (!force && !reviewRefreshDue(seededAt, now, new TZDate(now, TZ).getHours())) return false;
  await db.delete(businesses).where(eq(businesses.ownerId, u.id));
  try {
    await seed(u.id, REVIEW, true);
  } catch (e) {
    // Salon à moitié rempli : effacé, le prochain passage recommence.
    await db.delete(businesses).where(eq(businesses.ownerId, u.id));
    throw e;
  }
  return true;
}

/** Trois programmes d'exercices déjà suivis : un qui va bien, une douleur forte, un patient qui ne note plus rien. */
async function seedExercises(businessId: string, userId: string, cust: string[]) {
  const day = (n: number) => new TZDate(addDays(new TZDate(new Date(), TZ), n), TZ).toISOString().slice(0, 10);
  const ex = (id: string, name: string, detail: string, freq: "daily" | "alt" | "free" = "daily") => ({ id, name, detail, video: "", freq });
  const knee: PlanContent = { ...blankPlan(), title: "Genou droit", goal: "Monter les escaliers sans douleur.", stages: [
    { name: "Réveiller le muscle", avoid: "Pas de course ni de saut.", items: [ex("genou1", "Contraction de la cuisse", "Assis, jambe tendue. Serrez la cuisse 5 secondes. 3 séries de 10."), ex("genou2", "Lever de jambe tendue", "Allongé sur le dos. Montez la jambe à 30 cm, descendez lentement. 3 séries de 8.")] },
    { name: "Renforcer", avoid: "Pas de flexion complète du genou.", items: [ex("genou3", "Demi-squat contre un mur", "Dos au mur, descendez un peu et tenez 20 secondes. 4 fois."), ex("genou4", "Montée de marche", "Une petite marche, lentement. 3 séries de 8 par jambe."), ex("genou5", "Vélo", "15 minutes, sans forcer.", "alt")] },
    { name: "Reprendre le sport", avoid: "", items: [ex("genou6", "Fentes avant", "3 séries de 8 par jambe, dos droit.", "alt"), ex("genou7", "Marche rapide", "30 minutes.", "alt")] },
  ] };
  const shoulder: PlanContent = { ...blankPlan(), title: "Épaule gauche", goal: "Lever le bras sans gêne.", stages: [
    { name: "Assouplir", avoid: "Ne portez rien de lourd au-dessus de l'épaule.", items: [ex("epaule1", "Pendule", "Penché en avant, laissez le bras faire de petits cercles. 1 minute."), ex("epaule2", "Glissé sur la table", "Main posée sur un linge, avancez le bras doucement. 3 séries de 10.")] },
    { name: "Renforcer", avoid: "", items: [ex("epaule3", "Élastique, coude au corps", "Tirez vers l'extérieur, lentement. 3 séries de 12.", "alt")] },
  ] };
  const back: PlanContent = { ...blankPlan(), title: "Bas du dos", goal: "Rester assis au travail sans douleur.", stages: [{ name: "Bouger chaque jour", avoid: "Ne restez pas assis plus d'une heure d'affilée.", items: [ex("dos1", "Dos rond, dos creux", "À quatre pattes, lentement. 2 séries de 10."), ex("dos2", "Pont", "Sur le dos, montez le bassin et tenez 5 secondes. 3 séries de 8.")] }] };
  type Day = [ago: number, stage: number, done: string[], morning: number, during: number, note?: string];
  const plans: { customerId: string; content: PlanContent; start: number; stage: number; days: Day[] }[] = [
    { customerId: cust[0]!, content: knee, start: -12, stage: 1, days: [[12, 0, ["genou1", "genou2"], 5, 5], [11, 0, ["genou1", "genou2"], 5, 4], [10, 0, ["genou1"], 4, 4, "Un peu raide au réveil."], [9, 0, ["genou1", "genou2"], 4, 4], [8, 0, ["genou1", "genou2"], 4, 3], [6, 0, ["genou1", "genou2"], 3, 3], [5, 1, ["genou3", "genou4", "genou5"], 3, 4], [4, 1, ["genou3", "genou4"], 3, 3], [3, 1, ["genou3", "genou4", "genou5"], 2, 3], [2, 1, ["genou3", "genou4"], 2, 2], [1, 1, ["genou3", "genou4", "genou5"], 1, 2, "Escaliers montés sans douleur !"]] },
    { customerId: cust[1]!, content: shoulder, start: -6, stage: 0, days: [[6, 0, ["epaule1", "epaule2"], 3, 3], [5, 0, ["epaule1", "epaule2"], 3, 4], [4, 0, ["epaule1"], 4, 5], [2, 0, ["epaule1", "epaule2"], 4, 5], [1, 0, ["epaule1"], 6, 8, "Forte douleur en levant le bras, j'ai arrêté."]] },
    { customerId: cust[4]!, content: back, start: -9, stage: 0, days: [[9, 0, ["dos1", "dos2"], 4, 3], [8, 0, ["dos1"], 4, 3], [6, 0, ["dos1", "dos2"], 3, 3]] },
  ];
  for (const x of plans) {
    const [row] = await db.insert(exercisePlans).values({ businessId, customerId: x.customerId, token: randomBytes(20).toString("hex"), startsOn: day(x.start), endsOn: day(x.start + 42), stage: x.stage, contentEnc: seal(x.content), createdById: userId }).returning({ id: exercisePlans.id });
    await db.insert(exerciseDays).values(x.days.map(([ago, stage, done, morning, during, note]) => ({ planId: row!.id, day: day(-ago), contentEnc: seal({ stage, done, morning, during, note: note ?? "" } satisfies DayContent), doneAt: addDays(new Date(), -ago) })));
  }
  await db.insert(exerciseTemplates).values([{ businessId, content: knee }, { businessId, content: back }]);
}

async function seed(userId: string, profile?: DemoProfile, review = false) {
  const p = profile;
  const owner = p?.contactName?.trim() || "Julie Martin";
  const city = p?.city?.trim() || "Wavre";
  const trade = p?.name.trim() || "Cabinet Équilibre";
  const profession = p?.sector ? PROFESSIONS.find((x) => professionKey(x) === professionKey(p.sector!)) ?? p.sector : null;
  const { business, member } = await createBusiness({ id: userId, fullName: owner }, { name: review ? trade : `${trade} (démo)`, businessType: p ? profession : "Kinésithérapeute", city }, { trial: false, brand: "skydev" });
  const bid = business.id;
  const mid = member.id;
  await db.update(businesses).set({ isDemo: true, onboarding: { appsSetupAt: new Date().toISOString(), hiddenApps: [] }, address: "Rue de la Démo 1", postalCode: "1300" }).where(eq(businesses.id, bid));
  await db.insert(businessPlans).values({ businessId: bid, plan: "pro_plus", status: "active", isTrial: false, grantedUntil: new Date("2099-12-31T00:00:00Z"), stripeSubscriptionId: null, grantReminder: {} });
  await db.update(notificationSettings).set({ smsReminders: false }).where(eq(notificationSettings.businessId, bid));

  // Ambiance du métier (prospect) : design de la page, texte de présentation, descriptions des prestations.
  const vibe = p ? vibeFor(p.sector) : null;
  if (vibe) {
    const first = vibe.designs[0]!;
    await applyDemoDesign(bid, first.theme);
    if (vibe.about) await db.update(businesses).set({ aboutHtml: vibe.about }).where(eq(businesses.id, bid));
  }

  // Prestations.
  const palette = [p?.accent ?? "#4f46e5", "#0d9488", "#db2777", "#ea580c", "#2563eb", "#7c3aed"];
  const fromProfile = (p?.items ?? []).filter((i) => i.name.trim()).slice(0, 6).map((i, k) => ({ name: i.name.trim().slice(0, 120), durationMin: Math.min(480, parseDurationMin(i.detail) ?? 45), priceCents: parsePriceCents(i.price), color: palette[k % palette.length]!, description: vibe?.descriptions?.[i.name.trim()] ?? null }));
  const svcDefs = fromProfile.length ? fromProfile : p ? [{ name: "Rendez-vous", durationMin: 45, priceCents: null, color: palette[0]! }] : [
    { name: "Séance de kinésithérapie", durationMin: 30, priceCents: 3000, color: "#4f46e5" },
    { name: "Bilan initial", durationMin: 60, priceCents: 4500, color: "#0d9488" },
    { name: "Drainage lymphatique", durationMin: 45, priceCents: 4000, color: "#db2777" },
    { name: "Massage sportif", durationMin: 30, priceCents: 3500, color: "#ea580c" },
  ];
  const svc = await db.insert(services).values(svcDefs.map((s, i) => ({ businessId: bid, ...s, isActive: true, position: i + 1 }))).returning({ id: services.id, durationMin: services.durationMin, name: services.name });
  await db.insert(serviceMembers).values(svc.map((s) => ({ serviceId: s.id, memberId: mid })));
  if (!p && svc[2]) await db.insert(serviceHours).values({ serviceId: svc[2].id, weekday: 4, startTime: "14:00", endTime: "17:00" });

  // Clients fictifs, sans e-mail ni téléphone.
  const names = ["Léa Dumont", "Thomas Lambert", "Sarah Peeters", "Lucas Dubois", "Emma Jacobs", "Hugo Maes", "Chloé Willems", "Nathan Claes"];
  const cust = await db.insert(customers).values(names.map((n) => ({ businessId: bid, fullName: n, firstName: n.split(" ")[0], lastName: n.split(" ")[1], street: "Rue de l'Exemple 12", postalCode: "1300", city, createdManually: true }))).returning({ id: customers.id, name: customers.fullName });

  // Agenda de la semaine en cours.
  const monday = startOfWeek(new TZDate(new Date(), TZ), { weekStartsOn: 1 });
  const at = (dayOffset: number, h: number, m = 0) => { const d = addDays(monday, dayOffset); return new TZDate(d.getFullYear(), d.getMonth(), d.getDate(), h, m, TZ); };
  const plan: [number, number, number, number, number][] = [
    [0, 9, 0, 0, 1], [0, 10, 0, 0, 0], [0, 14, 30, 2, 3], [1, 9, 30, 1, 2], [1, 11, 0, 3, 0], [1, 16, 0, 4, 0],
    [2, 8, 30, 5, 0], [2, 13, 0, 6, 3], [3, 14, 0, 7, 2], [3, 15, 0, 0, 2], [3, 10, 0, 1, 0], [4, 9, 0, 2, 0], [4, 11, 30, 3, 1], [4, 15, 0, 4, 3],
  ];
  // Compte de contrôle : des rendez-vous tous les jours autour d'aujourd'hui, week-end compris.
  if (review) {
    const today = Math.round((new TZDate(new TZDate(new Date(), TZ).setHours(12, 0, 0, 0), TZ).getTime() - at(0, 12).getTime()) / 86400_000);
    const hours: [number, number][] = [[9, 0], [10, 15], [11, 30], [14, 0], [15, 30], [17, 0]];
    plan.splice(0, plan.length, ...Array.from({ length: 10 }, (_, k) => k - 2).flatMap((d) => hours.filter((_, i) => d === 0 || (i + d + 10) % 3 !== 0).map(([h, m], i) => [today + d, h, m, (i * 3 + d + 10) % names.length, (i + d + 10) % 5] as [number, number, number, number, number])));
  }
  await db.insert(appointments).values(plan.map(([d, h, m, c, s]) => {
    const start = at(d, h, m);
    s = s % svc.length;
    return { businessId: bid, memberId: mid, serviceId: svc[s]!.id, customerId: cust[c]!.id, contactName: cust[c]!.name, serviceName: svc[s]!.name, startsAt: new Date(start), endsAt: new Date(start.getTime() + Math.min(60, svc[s]!.durationMin) * 60000), status: "confirmed" as const, manageToken: randomBytes(16).toString("base64url"), source: "online" as const };
  }));

  // Dossier d'un patient (notes chiffrées comme les vraies).
  const notes = p
    ? [["Premier rendez-vous", "Exemple de note privée : ce que vous retenez de la séance. Elle est chiffrée, et seuls vous et les personnes que vous autorisez peuvent la lire."], ["Suivi", "Exemple : points abordés, prochaine étape, à revoir lors du prochain rendez-vous."]]
    : [["Bilan genou droit", "Douleur à la montée des escaliers. Amplitude 0–110°. Renforcement quadriceps, 2 séances par semaine."], ["Séance 3", "Nette amélioration, plus de douleur à la marche. Continuer les exercices à domicile."]];
  await db.insert(customerNotes).values(notes.map(([title, text], k) => ({ customerId: cust[0]!.id, date: new TZDate(addDays(monday, k ? -2 : -7), TZ).toISOString().slice(0, 10), title: title!, noteEnc: encrypt(text!), authorMemberId: mid })));

  if (!p) await seedExercises(bid, userId, cust.map((c) => c.id));

  // Factures : réglages vendeur fictifs, 2 factures émises et 1 devis.
  await db.insert(invoiceSettings).values({ businessId: bid, legalName: owner, tradeName: trade, street: "Rue de la Démo 1", zip: "1300", city, bce: "0000000097", email: "", iban: "BE68539007547034", vatRegime: "franchise" });
  const year = new Date().getFullYear();
  const seller = { legalName: owner, tradeName: trade, legalForm: "Personne physique", street: "Rue de la Démo 1", zip: "1300", city, country: "Belgique", bce: "0000000097", iban: "BE68539007547034", vatRegime: "franchise", color: p?.accent ?? "#4f46e5" };
  const client = (i: number) => ({ name: cust[i]!.name, contact: "", email: "", phone: "", vat: "", street: "Rue de l'Exemple 12", zip: "1300", city, country: "" });
  const day = (n: number) => new TZDate(addDays(new Date(), n), TZ).toISOString().slice(0, 10);
  const line = (desc: string, qty: number, price: number) => ({ id: randomBytes(4).toString("hex"), desc, qty, unit: "séance", price, vat: 0 });
  if (p) {
    const a = svc[0]!, b = svc[1] ?? svc[0]!;
    const price = (i: number) => (svcDefs[i]?.priceCents ?? 5000) / 100;
    const l1 = [line(a.name, 3, price(0))], l2 = [line(b.name, 1, price(svc[1] ? 1 : 0))], l3 = [line(a.name, 10, price(0))];
    const sumC = (ls: { qty: number; price: number }[]) => Math.round(ls.reduce((x, l) => x + l.qty * l.price, 0) * 100);
    await db.insert(salesDocuments).values([
      { businessId: bid, docType: "invoice", status: "paid", year, seq: 1, number: formatNumber("invoice", year, 1), comm: structComm(year, 1, "invoice"), issueDate: day(-12), serviceDate: day(-12), dueDate: day(3), paidDate: day(-5), customerId: cust[0]!.id, seller, client: client(0), lines: l1, htCents: sumC(l1), vatCents: 0, ttcCents: sumC(l1), issuedAt: new Date(), createdById: userId },
      { businessId: bid, docType: "invoice", status: "sent", year, seq: 2, number: formatNumber("invoice", year, 2), comm: structComm(year, 2, "invoice"), issueDate: day(-3), serviceDate: day(-3), dueDate: day(12), customerId: cust[1]!.id, seller, client: client(1), lines: l2, htCents: sumC(l2), vatCents: 0, ttcCents: sumC(l2), issuedAt: new Date(), createdById: userId },
      { businessId: bid, docType: "quote", status: "sent", year, seq: 1, number: formatNumber("quote", year, 1), issueDate: day(-1), validUntil: day(29), customerId: cust[2]!.id, seller, client: client(2), lines: l3, htCents: sumC(l3), vatCents: 0, ttcCents: sumC(l3), createdById: userId },
    ]);
  } else await db.insert(salesDocuments).values([
    { businessId: bid, docType: "invoice", status: "paid", year, seq: 1, number: formatNumber("invoice", year, 1), comm: structComm(year, 1, "invoice"), issueDate: day(-12), serviceDate: day(-12), dueDate: day(3), paidDate: day(-5), customerId: cust[0]!.id, seller, client: client(0), lines: [line("Séances de kinésithérapie", 4, 30)], htCents: 12000, vatCents: 0, ttcCents: 12000, issuedAt: new Date(), createdById: userId },
    { businessId: bid, docType: "invoice", status: "sent", year, seq: 2, number: formatNumber("invoice", year, 2), comm: structComm(year, 2, "invoice"), issueDate: day(-3), serviceDate: day(-3), dueDate: day(12), customerId: cust[1]!.id, seller, client: client(1), lines: [line("Bilan initial", 1, 45), line("Séance de kinésithérapie", 2, 30)], htCents: 10500, vatCents: 0, ttcCents: 10500, issuedAt: new Date(), createdById: userId },
    { businessId: bid, docType: "quote", status: "sent", year, seq: 1, number: formatNumber("quote", year, 1), issueDate: day(-1), validUntil: day(29), customerId: cust[2]!.id, seller, client: client(2), lines: [line("Programme de rééducation (10 séances)", 10, 30)], htCents: 30000, vatCents: 0, ttcCents: 30000, createdById: userId },
  ]);

  // Tâches, stock, fidélité.
  const [list] = await db.insert(todoLists).values({ businessId: bid, name: "Cabinet", color: "blue", createdByMemberId: mid }).returning({ id: todoLists.id });
  await db.insert(todoTasks).values([
    { businessId: bid, listId: list!.id, title: p ? "Envoyer les factures du mois" : "Commander des bandes de kinésio", dueDate: day(0), priority: 2, createdByMemberId: mid, position: 1 },
    { businessId: bid, listId: list!.id, title: p ? "Rappeler Thomas Lambert pour son prochain rendez-vous" : "Rappeler la mutuelle de M. Lambert", dueDate: day(1), dueTime: "10:00", priority: 1, createdByMemberId: mid, position: 2 },
    { businessId: bid, listId: list!.id, title: "Mettre à jour les horaires de Noël", dueDate: day(5), createdByMemberId: mid, position: 3 },
  ]);
  if (!p) await db.insert(products).values([
    { businessId: bid, name: "Bande de kinésio 5 cm", priceCents: 1290, stockQty: 3, minQty: 5, category: "Consommables" },
    { businessId: bid, name: "Huile de massage 500 ml", priceCents: 1850, stockQty: 12, minQty: 4, category: "Consommables" },
    { businessId: bid, name: "Balle de massage", priceCents: 990, stockQty: 20, minQty: 5, category: "Vente" },
  ]);
  if (review) await db.insert(products).values([
    { businessId: bid, name: "Shampoing doux 250 ml", priceCents: 1490, stockQty: 14, minQty: 5, category: "Vente" },
    { businessId: bid, name: "Huile de soin 100 ml", priceCents: 2250, stockQty: 3, minQty: 4, category: "Vente" },
    { businessId: bid, name: "Cire coiffante", priceCents: 1290, stockQty: 9, minQty: 3, category: "Vente" },
  ]);
  await db.insert(loyaltySettings).values({ businessId: bid, goal: 10, reward: p ? "Un rendez-vous offert" : "Une séance offerte", qrEnabled: true, autoAppointment: true });
  await db.insert(loyaltyCards).values([0, 1, 4].map((i, k) => ({ businessId: bid, customerId: cust[i]!.id, stamps: [7, 3, 10][k]!, token: randomBytes(16).toString("base64url"), lastStampAt: new Date() })));
  return bid;
}

/** Pose un design sur la page de réservation d'une démo (créée au besoin). */
export async function applyDemoDesign(businessId: string, theme: Partial<BookingTheme>) {
  const [cur] = await db.select({ theme: bookingPageSettings.theme }).from(bookingPageSettings).where(eq(bookingPageSettings.businessId, businessId));
  const next = { ...(cur?.theme ?? {}), ...theme } as BookingTheme;
  if (cur) await db.update(bookingPageSettings).set({ theme: next }).where(eq(bookingPageSettings.businessId, businessId));
  else await db.insert(bookingPageSettings).values({ businessId, theme: next });
}

/** Le visiteur d'une démo arrive sur l'inscription (bandeau, encart ou « Garder ma page ») : on compte le clic. */
export async function countDemoCta(userId: string) {
  await db.update(demoVisits).set({ ctaClicks: sql`${demoVisits.ctaClicks} + 1`, lastSeenAt: new Date() }).where(eq(demoVisits.userId, userId)).catch(() => {});
}
