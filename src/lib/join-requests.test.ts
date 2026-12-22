import assert from "node:assert/strict";
import { test } from "node:test";
import { followRequests, type JoinRow } from "./join-requests";

const row = (businessId: string, status: JoinRow["status"]): JoinRow => ({ memberId: `m-${businessId}`, businessId, name: businessId, photoUrl: null, businessType: null, city: null, status });
const states = (r: JoinRow[]) => r.map((x) => `${x.businessId}:${x.status}`).join(" ");

test("suivi d'une demande pour rejoindre une entreprise", () => {
  assert.equal(states(followRequests([row("a", "requested")], [row("a", "requested")])), "a:requested");
  assert.equal(states(followRequests([row("a", "requested")], [row("a", "active"), row("b", "active")])), "a:active");
  assert.equal(states(followRequests([row("a", "requested")], [])), "a:refused");
  assert.equal(states(followRequests([row("a", "refused")], [row("a", "requested")])), "a:requested");
  assert.equal(states(followRequests([row("a", "active")], [row("a", "active"), row("c", "requested")])), "c:requested a:active");
});
