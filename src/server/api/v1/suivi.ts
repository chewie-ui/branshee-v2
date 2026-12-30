import "server-only";
import { headers } from "next/headers";
import { asPeriod, rangeOf, type Metric, type Range, type SectionId, type Unit } from "@/lib/stats";
import { scaledQty, yieldText } from "@/lib/training";
import { todayIn } from "@/lib/planning";
import { clockIn, clockOut, endBreak, startBreak } from "@/server/actions/timeclock";
import { markLearned } from "@/server/actions/training";
import { fail, forbidden, invalid, type ApiRequest, type Route } from "@/server/api/http";
import { currentContext, type AppContext } from "@/server/context";
import { isLocked } from "@/server/plan";
import { appointmentStats, customerStats, growthStats, hoursStats, moneyStats, salesStats, taskStats, teamStats, timeStats, visitStats, type Row } from "@/server/stats";
import { statsSections } from "@/server/stats-access";
import { myClock, timeclockRights } from "@/server/timeclock";
import { guideOf, guidesFor, teamProgress, trainingManager } from "@/server/training";

/** API mobile : Statistiques (chiffres prêts à afficher), Pointage (sa propre journée) et Formation (lire et apprendre une fiche). */

async function need(app: "stats" | "horaires" | "formation"): Promise<AppContext> {
  const ctx = await currentContext();
  if (!ctx) return fail(409, "no_establishment", "Créez ou rejoignez d'abord une entreprise.");
  if (!ctx.canApp(app)) return forbidden();
  const method = (await headers()).get("x-method") ?? "POST";
  if (method !== "GET" && (await isLocked(ctx.business.id, ctx.business.brand))) return fail(402, "read_only", "Votre essai est terminé : abonnez-vous pour continuer à modifier.");
  return ctx;
}

type Tile = { label: string; value: number; prev: number | null; unit: Unit; /** Une baisse est une bonne nouvelle (dépenses, annulations). */ lowerIsBetter?: boolean };
type List = { title: string; unit: Unit; rows: Row[] };
type Section = { id: SectionId; label: string; tiles: Tile[]; series: { unit: Unit; values: number[] } | null; lists: List[] };
const tile = (label: string, m: Metric, unit: Unit = "n", lowerIsBetter = false): Tile => ({ label, value: m.cur, prev: m.prev, unit, lowerIsBetter });
const lists = (...l: List[]) => l.filter((x) => x.rows.length).map((x) => ({ ...x, rows: x.rows.map((r) => ({ label: r.label, value: Number(r.value) })) }));

async function section(ctx: AppContext, id: SectionId, r: Range, today: string): Promise<Section> {
  const team = timeclockRights(ctx).viewTeam, me = team ? null : ctx.member.id;
  if (id === "argent") {
    const m = await moneyStats(ctx, r, today);
    return { id, label: "Argent", series: null, tiles: [{ label: "Vendu hors TVA", value: m.cur.income, prev: m.prev.income, unit: "eur" }, { label: "Dépensé", value: m.cur.expenses, prev: m.prev.expenses, unit: "eur", lowerIsBetter: true }, { label: "Reste", value: m.cur.profit, prev: m.prev.profit, unit: "eur" }, { label: "À encaisser", value: m.due.total, prev: null, unit: "eur" }], lists: lists({ title: "Meilleurs clients", unit: "eur", rows: m.clients }, { title: "Dépenses", unit: "eur", rows: m.cur.categories }) };
  }
  if (id === "rendez-vous") {
    const a = await appointmentStats(ctx, r);
    return { id, label: "Rendez-vous", series: { unit: "n", values: a.count.series }, tiles: [tile("Rendez-vous", a.count), tile("Temps réservé", a.minutes, "min"), tile("Annulés", a.cancelled, "n", true), tile("Absents", a.missed, "n", true)], lists: lists({ title: "Prestations", unit: "n", rows: a.services }, { title: "Jours", unit: "n", rows: a.count.cur ? ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((label, i) => ({ label, value: a.weekdays[i]! })) : [] }) };
  }
  if (id === "clients") {
    const [c, v, g] = await Promise.all([customerStats(ctx, r), visitStats(ctx, r), growthStats(ctx, r)]);
    return { id, label: "Clients", series: { unit: "n", values: c.fresh.series }, tiles: [tile("Nouveaux", c.fresh), { label: "En tout", value: c.total, prev: null, unit: "n" }, { label: "Reviennent", value: v.seen ? (v.back / v.seen) * 100 : 0, prev: null, unit: "pct" }, tile("Avis demandés", g.asked)], lists: lists({ title: "Les plus fidèles", unit: "n", rows: v.top }, { title: "Villes", unit: "n", rows: c.cities }) };
  }
  if (id === "ventes") {
    const s = await salesStats(ctx, r);
    return { id, label: "Ventes", series: { unit: "eur", values: s.total.series }, tiles: [tile("Vendu", s.total, "eur"), tile("Tickets", s.tickets), tile("Caisse", s.pos, "eur"), tile("Commandes", s.orders)], lists: lists({ title: "Produits les plus vendus", unit: "n", rows: s.products }, { title: "Plats les plus commandés", unit: "n", rows: s.dishes }) };
  }
  if (id === "heures") {
    const h = await hoursStats(ctx, r);
    return { id, label: "Heures de travail", series: { unit: "min", values: h.metric.series }, tiles: [{ label: "Heures pointées", value: h.metric.cur, prev: h.metric.prev, unit: "min" }], lists: lists({ title: "Par personne", unit: "min", rows: h.people.map((p) => ({ label: h.names[p.id] ?? "", value: p.worked })).filter((p) => p.label && p.value) }) };
  }
  if (id === "temps") {
    const [t, k] = await Promise.all([timeStats(ctx, r, today, me), taskStats(ctx, r, me)]);
    return { id, label: "Projets et tâches", series: { unit: "min", values: t.total.series }, tiles: [tile("Temps noté", t.total, "min"), tile("Tâches finies", k)], lists: lists({ title: "Projets", unit: "min", rows: t.projects }, { title: "Par personne", unit: "min", rows: t.people }) };
  }
  const e = await teamStats(ctx, r);
  return { id, label: "Équipe", series: null, tiles: [], lists: lists({ title: "Rendez-vous par personne", unit: "n", rows: e.appts }, { title: "Tâches finies par personne", unit: "n", rows: e.tasks }) };
}

const clock = async (ctx: AppContext) => myClock(ctx);
const CLOCK = { in: clockIn, out: clockOut, pause: startBreak, resume: endBreak } as const;

export const suiviRoutes: Route[] = [
  {
    method: "GET",
    path: "/stats",
    handler: async (r: ApiRequest) => {
      const ctx = await need("stats");
      const today = todayIn(ctx.business.timezone || "Europe/Brussels");
      const range = rangeOf(asPeriod(r.query.get("p")), today);
      const allowed = await statsSections(ctx);
      const order = (["argent", "rendez-vous", "ventes", "clients", "heures", "temps", "equipe"] as SectionId[]).filter((x) => allowed.has(x));
      const all = await Promise.all(order.map((id) => section(ctx, id, range, today)));
      return { period: range.id, from: range.from, to: range.to, unit: range.unit, sections: all.filter((s) => s.tiles.length || s.lists.length) };
    },
  },
  { method: "GET", path: "/clock", handler: async () => clock(await need("horaires")) },
  {
    method: "POST",
    path: "/clock/:action",
    handler: async (r) => {
      const ctx = await need("horaires");
      const run = CLOCK[r.params.action as keyof typeof CLOCK];
      if (!run) return fail(404, "not_found", "Action inconnue.");
      const res = await run();
      if (!res.ok) return invalid(res.error);
      return { ...(await clock(ctx)), message: res.message ?? null };
    },
  },
  {
    method: "GET",
    path: "/training",
    handler: async () => {
      const ctx = await need("formation"), manager = trainingManager(ctx);
      const [guides, progress] = await Promise.all([guidesFor(ctx), manager ? teamProgress(ctx) : null]);
      return { manager, guides: guides.map((g) => ({ id: g.id, title: g.title, category: g.category, summary: g.summary, hasVideo: !!g.videoId, published: g.published, learned: g.learned, again: g.before && !g.learned })), team: progress?.team.map((p) => ({ id: p.id, name: p.name, done: p.done, total: progress.total })) ?? [] };
    },
  },
  {
    method: "GET",
    path: "/training/:id",
    handler: async (r) => {
      const ctx = await need("formation"), g = await guideOf(ctx, r.params.id!);
      if (!g) return fail(404, "not_found", "Fiche introuvable.");
      const mine = (await guidesFor(ctx)).find((x) => x.id === g.id);
      return { guide: { id: g.id, title: g.title, category: g.category, summary: g.summary, tips: g.tips, hasVideo: !!g.videoId, published: g.published, learned: !!mine?.learned, yield: g.yieldQty ? yieldText(g.yieldQty, g.yieldUnit ?? "") : null, items: g.items.map((i) => ({ name: i.name, qty: scaledQty(i, 1) })), steps: g.steps.map((s) => ({ text: s.text, hasPhoto: !!s.photo })) } };
    },
  },
  {
    method: "POST",
    path: "/training/:id/learned",
    handler: async (r) => {
      await need("formation");
      const res = await markLearned(r.params.id!);
      return res.ok ? { ok: true } : invalid(res.error);
    },
  },
];
