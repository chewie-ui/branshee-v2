import assert from "node:assert/strict";
import { test } from "node:test";
import { freeSlotsMessage, nextFreeDays, spreadTimes } from "@/lib/free-slots";

const slots = (...t: string[]) => t.map((time) => ({ time }));

test("peu de créneaux : tous, triés et sans doublon", () => assert.deepEqual(spreadTimes(["14:00", "09:00", "09:00"]), ["09:00", "14:00"]));
test("beaucoup de créneaux : répartis, le premier et le dernier compris", () => assert.deepEqual(spreadTimes(["09:00", "09:30", "10:00", "11:00", "14:00", "15:00", "16:00"]), ["09:00", "10:00", "14:00", "16:00"]));
test("les jours complets sont sautés et le nombre de jours est limité", () =>
  assert.deepEqual(nextFreeDays({ "2027-01-06": slots("10:00"), "2027-01-04": [], "2027-01-05": slots("09:00"), "2027-01-07": slots("11:00") }, 2), [{ date: "2027-01-05", times: ["09:00"] }, { date: "2027-01-06", times: ["10:00"] }]));
test("message avec le lien de réservation", () =>
  assert.equal(
    freeSlotsMessage({ days: [{ date: "2027-01-04", times: ["09:00", "14:30"] }], service: "Coupe", url: "https://skydev.be/pro/lea", locale: "fr" }),
    "Mes prochaines places libres pour «\u00a0Coupe\u00a0»\u00a0:\n• Lundi 4 janvier\u00a0: 09:00, 14:30\n\nRéservez ici\u00a0: https://skydev.be/pro/lea",
  ));
test("sans réservation en ligne : pas de lien", () => assert.match(freeSlotsMessage({ days: [{ date: "2027-01-04", times: ["09:00"] }], service: "Cut", url: null, locale: "en" }), /Monday,? 4 January: 09:00\n\nReply to this message to book\.$/));
