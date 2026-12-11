import { test } from "node:test";
import assert from "node:assert/strict";
import { isBot } from "./bot-ua";

test("robots reconnus, vrais navigateurs laissés passer", () => {
  for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "facebookexternalhit/1.1", "WhatsApp/2.23", "curl/8.4.0", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0", "", null]) assert.equal(isBot(ua), true, String(ua));
  for (const ua of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"]) assert.equal(isBot(ua), false, ua);
});
