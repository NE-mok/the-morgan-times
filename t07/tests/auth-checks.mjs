import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

export async function runChecks(send, lookupHashes, unlocked=false, base="http://127.0.0.1:8787") {
  const prefix = "step4-" + randomBytes(6).toString("hex");
  const emailA = prefix + "-a@example.invalid";
  const emailB = prefix + "-b@example.invalid";
  const password = randomBytes(24).toString("hex");
  const check = async (method, path, expected, { body, cookie, origin = base } = {}) => {
    const headers = { Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const r = await send(new Request(base + path, { method, headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    assert.equal(r.status, expected, method + " " + path);
    const value = await r.json();
    assert.equal(JSON.stringify(value).includes(password), false);
    assert.equal(Object.hasOwn(value, "token"), false);
    assert.equal(Object.hasOwn(value.session ?? {}, "token"), false);
    assert.equal(r.headers.get("cache-control"), "no-store");
    console.log(method + " " + path + " -> " + r.status + (value.code ? " " + value.code : ""));
    return { value, cookies: r.headers.getSetCookie() };
  };
  function getCookie(r) {
    const c = r.cookies.find(c => c.startsWith((base.startsWith("https:")?"__Secure-":"")+"better-auth.session_token="));
    assert.ok(c, "session cookie absent");
    assert.match(c, /;\s*HttpOnly/i);
    assert.match(c, /;\s*SameSite=Lax/i);
    if (base.startsWith("https:")) { assert.match(c,/;\s*Secure(?:;|$)/i); assert.doesNotMatch(c,/;\s*Domain=/i); }
    const pair = c.split(";")[0];
    assert.ok(pair.length > 40);
    return pair;
  }
  await check("GET", "/api/health", 200);
  await check("GET", "/api/diary", 401);
  await check("POST", "/api/auth/sign-up/email", 403, { origin: "https://example.invalid", body: { name: "A", email: emailA, password } });
  const a = await check("POST", "/api/auth/sign-up/email", 200, { body: { name: "Step4 A", email: emailA, password } });
  const cookieA = getCookie(a);
  const b = await check("POST", "/api/auth/sign-up/email", 200, { body: { name: "Step4 B", email: emailB, password } });
  assert.notEqual(a.value.user.id, b.value.user.id);
  await check("POST", "/api/auth/sign-up/email", 422, { body: { name: "Duplicate", email: emailA, password } });
  const wrong = await check("POST", "/api/auth/sign-in/email", 401, { body: { email: emailA, password: password + "x" } });
  const missing = await check("POST", "/api/auth/sign-in/email", 401, { body: { email: prefix + "-missing@example.invalid", password } });
  assert.deepEqual(wrong.value, missing.value);
  const login = await check("POST", "/api/auth/sign-in/email", 200, { body: { email: emailA, password } });
  const cookie = getCookie(login);
  assert.notEqual(cookieA, cookie);
  const session = await check("GET", "/api/auth/get-session", 200, { cookie });
  assert.equal(session.value.user.id, a.value.user.id);
  const ttl = Date.parse(session.value.session.expiresAt) - Date.now();
  assert.ok(ttl > 86300000 && ttl <= 86410000, "session expiry not 24 hours");
  console.log("Session lifetime: 24 hours; cookie: [MASKED]; attributes: HttpOnly, SameSite=Lax (local HTTP or HTTPS; Secure verified for HTTPS)");
  await check("GET", "/api/plans", unlocked?200:503, { cookie });
  await check("POST", "/api/auth/sign-out", 200, { cookie, body: {} });
  await check("GET", "/api/auth/get-session", 401, { cookie });
  await check("GET", "/api/plans", 401, { cookie });
  if (lookupHashes) {
    const hashes = await lookupHashes(emailA, emailB);
    assert.equal(hashes.length, 2);
    assert.ok(hashes.every(x => x && x !== password));
    assert.notEqual(hashes[0], hashes[1]);
    console.log("Database password hashing: PASS (same password, different stored values)");
  }
  console.log("Test accounts (no passwords): " + emailA + ", " + emailB);
  console.log("STEP 4 API checks: PASS");
}
