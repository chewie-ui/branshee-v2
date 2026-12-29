import { test } from "node:test";
import assert from "node:assert/strict";
import { hoursSummary, type HoursEntry } from "@/lib/hours";
import { rangeOf } from "@/lib/stats";

const NOW = new Date("2026-12-29T13:00:00Z");
const at = (day: string, h: string) => new Date(`${day}T${h}:00Z`);
const e = (memberId: string, day: string, a: string, z: string | null, breaks: [string, string | null][] = []): HoursEntry => ({ memberId, day, clockIn: at(day, a), clockOut: z ? at(day, z) : null, breaks: breaks.map(([s, f]) => ({ start: at(day, s).toISOString(), end: f ? at(day, f).toISOString() : null })) });

test("heures : pauses déduites, deux pointages le même jour réunis, pointage en cours compté", () => {
  const s = hoursSummary([
    e("a", "2026-12-28", "08:00", "12:00"),
    e("a", "2026-12-28", "13:00", "17:00", [["15:00", "15:15"]]),
    e("b", "2026-12-28", "09:00", "11:00"),
    e("a", "2026-12-29", "09:00", null, [["12:30", null]]),
  ], [], rangeOf("7j", "2026-12-29"), NOW);
  assert.equal(s.worked, 465 + 120 + 210);
  assert.equal(s.pause, 15 + 30);
  assert.deepEqual([s.today, s.week, s.days], [210, 795, 3]);
  assert.deepEqual(s.people.map((p) => [p.id, p.worked, p.days]), [["a", 675, 2], ["b", 120, 1]]);
  assert.deepEqual(s.live.map((l) => [l.memberId, l.onBreak]), [["a", true]]);
  assert.equal(s.metric.series.at(-1), 210);
  assert.deepEqual(s.weekdays.slice(0, 2), [585, 210]);
  const d = s.rows.find((x) => x.memberId === "a" && x.day === "2026-12-28")!;
  assert.equal(d.out!.toISOString(), at("2026-12-28", "17:00").toISOString());
});

test("heures : un départ oublié n'est pas compté, mais signalé", () => {
  const s = hoursSummary([e("a", "2026-12-26", "08:00", null)], [], rangeOf("7j", "2026-12-29"), NOW);
  assert.deepEqual([s.worked, s.forgotten, s.live.length, s.people.length], [0, 1, 0, 0]);
});

test("heures : l'écart avec le planning s'arrête à hier", () => {
  const plan = [{ memberId: "a", day: "2026-12-28", minutes: 480 }, { memberId: "a", day: "2026-12-29", minutes: 480 }];
  const s = hoursSummary([e("a", "2026-12-28", "08:00", "17:00"), e("a", "2026-12-29", "09:00", null)], plan, rangeOf("7j", "2026-12-29"), NOW);
  assert.deepEqual([s.planned, s.gap, s.people[0]!.gap], [480, 60, 60]);
  // Une personne sans planning, ou un jour d'avant le premier planning, ne gonfle pas l'écart.
  const more = hoursSummary([e("a", "2026-12-28", "08:00", "17:00"), e("a", "2026-12-26", "08:00", "17:00"), e("b", "2026-12-28", "08:00", "17:00")], plan, rangeOf("7j", "2026-12-29"), NOW);
  assert.deepEqual([more.gap, more.people.map((p) => p.gap)], [60, [60, null]]);
  assert.equal(hoursSummary([e("a", "2026-12-28", "08:00", "17:00")], [], rangeOf("7j", "2026-12-29"), NOW).gap, null);
});
