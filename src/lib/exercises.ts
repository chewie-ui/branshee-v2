import { addDays } from "@/lib/planning";
import { isPatientProfession } from "@/lib/terminology";
import { z } from "@/lib/zod";

/** Programmes d'exercices à la maison. Skydev affiche ce que le pro a écrit et ce que le patient a noté : il ne décide rien. */
export const FREQ = { daily: "Tous les jours", alt: "1 jour sur 2", free: "Quand c'est possible" } as const;
export type Freq = keyof typeof FREQ;

const text = (max: number) => z.string().trim().max(max).default("");
export const planSchema = z.object({
  title: z.string().trim().min(1, "Donnez un nom au programme.").max(80),
  /** Le but, en une phrase, montré en haut chez le patient. */
  goal: text(200),
  stages: z.array(z.object({
    name: text(60),
    avoid: text(300),
    items: z.array(z.object({
      id: z.string().regex(/^[a-z0-9]{4,24}$/),
      name: z.string().trim().min(1, "Donnez un nom à chaque exercice.").max(100),
      detail: text(500),
      video: z.union([z.literal(""), z.url({ protocol: /^https$/, message: "Le lien de la vidéo doit commencer par https://" }).max(500)]).default(""),
      freq: z.enum(["daily", "alt", "free"]).default("daily"),
    })).min(1, "Ajoutez au moins un exercice à chaque étape.").max(15),
  })).min(1).max(6),
  /** Questions de douleur posées au patient. */
  askMorning: z.boolean().default(true),
  askDuring: z.boolean().default(true),
  /** Jusqu'à `okMax` : on continue. À partir de `stopMin` : on arrête. Seuils et consignes sont ceux du pro. */
  okMax: z.number().int().min(0).max(8).default(3),
  stopMin: z.number().int().min(1).max(10).default(6),
  tipOk: text(300),
  tipMid: text(300),
  tipStop: text(300),
}).refine((p) => p.stopMin > p.okMax, { message: "Le seuil « stop » doit être plus haut que le seuil « ça va ».", path: ["stopMin"] });
export type PlanContent = z.infer<typeof planSchema>;
export type Exercise = PlanContent["stages"][number]["items"][number];

const pain = z.number().int().min(0).max(10).nullable().default(null);
export const daySchema = z.object({ stage: z.number().int().min(0).max(5).default(0), done: z.array(z.string().max(24)).max(15).default([]), morning: pain, during: pain, note: text(600) });
export type DayContent = z.infer<typeof daySchema>;
export type DayLog = DayContent & { day: string; validated: boolean };

export const emptyDay = (day: string, stage: number): DayLog => ({ day, stage, done: [], morning: null, during: null, note: "", validated: false });
export const worst = (d: Pick<DayContent, "morning" | "during"> | undefined) => (!d || (d.morning === null && d.during === null) ? null : Math.max(d.morning ?? 0, d.during ?? 0));
export type Zone = "ok" | "mid" | "stop";
export const zoneOf = (v: number, p: Pick<PlanContent, "okMax" | "stopMin">): Zone => (v <= p.okMax ? "ok" : v >= p.stopMin ? "stop" : "mid");

/** Le patient corrige jusqu'à une semaine en arrière, jamais en avance. */
export const editableDay = (day: string, today: string, startsOn: string, endsOn: string | null) => day <= today && day >= startsOn && day >= addDays(today, -7) && (!endsOn || day <= endsOn);

export function planStats(logs: DayLog[], startsOn: string, endsOn: string | null, today: string) {
  const done = new Set(logs.filter((l) => l.validated).map((l) => l.day));
  const last = endsOn && endsOn < today ? endsOn : today;
  let elapsed = 0;
  for (let d = startsOn; d <= last && elapsed < 400; d = addDays(d, 1)) elapsed++;
  // La journée en cours n'est pas perdue tant qu'elle n'est pas finie.
  let streak = 0;
  for (let d = done.has(last) || last < today ? last : addDays(last, -1); d >= startsOn && done.has(d); d = addDays(d, -1)) streak++;
  const latest = [...done].sort().at(-1) ?? null;
  const missed = (() => { let n = 0; for (let d = addDays(today, -1); d >= startsOn && !done.has(d) && n < 60; d = addDays(d, -1)) n++; return n; })();
  const recent = logs.filter((l) => l.day > addDays(today, -7)).map(worst).filter((v): v is number => v !== null);
  return { done: done.size, elapsed, streak, latest, missed, pain7: recent.length ? Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10 : null };
}

/** Ce que le pro doit regarder : douleur forte notée ces 3 derniers jours, ou plus rien depuis 3 jours. */
export function attention(logs: DayLog[], p: Pick<PlanContent, "okMax" | "stopMin">, startsOn: string, today: string): "pain" | "silent" | null {
  if (logs.some((l) => l.day > addDays(today, -3) && zoneOf(worst(l) ?? 0, p) === "stop")) return "pain";
  return planStats(logs, startsOn, null, today).missed >= 3 ? "silent" : null;
}

export const newItemId = () => Math.random().toString(36).slice(2, 10).padEnd(6, "0");
export const newItem = (): Exercise => ({ id: newItemId(), name: "", detail: "", video: "", freq: "daily" });
export const blankPlan = (): PlanContent => ({
  title: "", goal: "", stages: [{ name: "", avoid: "", items: [newItem()] }], askMorning: true, askDuring: true, okMax: 3, stopMin: 6,
  tipOk: "Continuez comme ça.", tipMid: "Allégez la prochaine séance et parlez-en à votre prochain rendez-vous.", tipStop: "Arrêtez les exercices et contactez-moi avant de reprendre.",
});

/** Métiers qui donnent des exercices : soignants, coachs, sport. */
export const givesExercises = (businessType: string | null | undefined) => isPatientProfession(businessType) || /coach|sport|fitness|pilates|yoga|gym/i.test(businessType ?? "");
