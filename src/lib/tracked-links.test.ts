import assert from "node:assert/strict";
import { test } from "node:test";
import { isBot } from "./bot-ua";
import { feedViews, safeDestination, slugCode, trackedTarget, youtubeId } from "./tracked-links";

test("adresse d'arrivée : provenance ajoutée, jamais hors du site", () => {
  assert.equal(trackedTarget({ code: "mille", network: "youtube", destination: "/apps/comptabilite" }), "/apps/comptabilite?utm_source=youtube&utm_medium=video&utm_campaign=mille");
  assert.equal(trackedTarget({ code: "a", network: "tiktok", destination: "/inscription?ref=X" }), "/inscription?ref=X&utm_source=tiktok&utm_medium=video&utm_campaign=a");
  for (const bad of ["//mal.com", "https://mal.com", "/\\mal.com", "javascript:alert(1)", ""]) assert.equal(safeDestination(bad), "/");
});

test("vidéo YouTube et code", () => {
  for (const u of ["https://youtu.be/Ckqf-b5FSto", "https://www.youtube.com/watch?v=Ckqf-b5FSto&t=3", "youtube.com/shorts/Ckqf-b5FSto?x=1", "https://m.youtube.com/watch?app=desktop&v=Ckqf-b5FSto"]) assert.equal(youtubeId(u), "Ckqf-b5FSto");
  assert.equal(youtubeId("https://exemple.be/watch?v=Ckqf-b5FSto"), null);
  assert.equal(slugCode("À 1 000 € : combien ?"), "a-1-000-combien");
});

test("vues du flux", () => {
  const m = feedViews('<feed><yt:channelId>UC</yt:channelId><entry><yt:videoId>Ckqf-b5FSto</yt:videoId><media:community><media:statistics views="12"/></media:community></entry></feed>');
  assert.deepEqual([...m], [["Ckqf-b5FSto", 12]]);
});

test("le navigateur intégré de LinkedIn est une personne, son robot non", () => {
  assert.ok(!isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [LinkedInApp]/9.30"));
  assert.ok(isBot("LinkedInBot/1.0 (compatible; Mozilla/5.0)"));
});
