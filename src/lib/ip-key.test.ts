import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceName, ipKey, maskEmail } from "./ip-key";

test("même endroit : IPv4 entière, réseau /64 en IPv6", () => {
  assert.equal(ipKey("81.240.10.5"), "81.240.10.5");
  assert.equal(ipKey("::ffff:81.240.10.5"), "81.240.10.5");
  assert.equal(ipKey("2a02:a03f:1:2:aaaa:bbbb:cccc:dddd"), ipKey("2a02:a03f:0001:2::9"));
  assert.notEqual(ipKey("2a02:a03f:1:2::9"), ipKey("2a02:a03f:1:3::9"));
  assert.deepEqual([ipKey(null), ipKey("999.1.1.1"), ipKey("abc"), ipKey("1::2::3")], [null, null, null, null]);
});
test("journal : adresse masquée, appareil lisible", () => {
  assert.equal(maskEmail("quentin@gmail.com"), "q…@gmail.com");
  assert.equal(deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537"), "Chrome · Windows");
});
