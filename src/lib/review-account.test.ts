import assert from "node:assert/strict";
import { test } from "node:test";
import { isReviewAccount, REVIEW_EMAIL, reviewRefreshDue } from "@/lib/review-account";

const now = new Date("2027-01-04T11:00:00Z"), ago = (h: number) => new Date(now.getTime() - h * 3600_000);
test("compte de contrôle reconnu, et lui seul", () => {
  assert.ok(isReviewAccount(REVIEW_EMAIL.toUpperCase()));
  assert.ok(!isReviewAccount("autre@demo.skydev.be") && !isReviewAccount(null));
});
test("remise à neuf : à midi, ou tout de suite sans salon, jamais deux fois de suite", () => {
  assert.ok(reviewRefreshDue(null, now, 3));
  assert.ok(reviewRefreshDue(ago(24), now, 12));
  assert.ok(!reviewRefreshDue(ago(24), now, 20));
  assert.ok(!reviewRefreshDue(ago(0.5), now, 12));
  assert.ok(reviewRefreshDue(ago(50), now, 20));
});
