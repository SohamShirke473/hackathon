import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

// Ephemeral signing key: exercises the installed Clerk SDK, with no real account
// credentials, identity injection, network JWKS request, or persisted private key.
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const issuer = "https://civic-auth-test.clerk.accounts.dev";
process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "clerk";
process.env.LOG_LEVEL = "fatal";
process.env.CLERK_TELEMETRY_DISABLED = "1";
process.env.CLERK_PUBLISHABLE_KEY =
  "pk_test_" + Buffer.from("civic-auth-test.clerk.accounts.dev$").toString("base64");
process.env.CLERK_SECRET_KEY = "sk_test_synthetic_auth_fixture";
process.env.CLERK_JWT_KEY = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
process.env.CLERK_AUTHORIZED_PARTIES = "http://localhost:5173";
const { createApp } = await import("../src/app.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { CivicService } = await import("../src/modules/civic/service.ts");

function token(user: string, claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "ephemeral-test" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({
      iss: issuer,
      sub: user,
      sid: "sess_" + user,
      azp: "http://localhost:5173",
      iat: now - 10,
      nbf: now - 10,
      exp: now + 120,
      v: 2,
      ...claims,
    }),
  ).toString("base64url");
  const body = `${header}.${payload}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), keys.privateKey).toString("base64url")}`;
}

test("Clerk verifies session signatures and isolates every owned resource over HTTP", async (t) => {
  const store = new MemoryStore();
  const server = createApp({ service: new CivicService(store) }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function request(
    path: string,
    bearer?: string,
    method = "GET",
    body?: unknown,
    status = 200,
    extra: Record<string, string> = {},
  ) {
    const response = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...extra,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    assert.ok(response.status < 300 || response.status >= 400, "API authentication must not redirect");
    if (status === 401) assert.equal(response.headers.get("location"), null);
    const data = (await response.json()) as Record<string, unknown>;
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  await request("/health");
  await request("/ready");
  await request("/api/plans", undefined, "GET", undefined, 401);
  await request("/api/hello", undefined, "GET", undefined, 401);
  await request("/api/plans", "malformed.jwt", "GET", undefined, 401);
  const alice = token("user_alice"),
    bob = token("user_bob");
  const [head, payload, signature] = alice.split(".");
  await request(
    "/api/plans",
    `${head}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`,
    "GET",
    undefined,
    401,
  );
  await request(
    "/api/plans",
    token("user_alice", { exp: Math.floor(Date.now() / 1000) - 60 }),
    "GET",
    undefined,
    401,
  );
  await request(
    "/api/plans",
    token("user_alice", { azp: "https://untrusted.example" }),
    "GET",
    undefined,
    401,
  );
  await request(
    "/api/plans",
    token("user_alice", { nbf: Math.floor(Date.now() / 1000) + 60 }),
    "GET",
    undefined,
    401,
  );
  await request("/api/plans", token("user_alice", { sts: "pending" }), "GET", undefined, 401);
  const key = randomUUID(),
    input = { query: "How can I get my passport police verified?" };
  const plan = await request("/api/plans", alice, "POST", input, 201, {
    "Idempotency-Key": key,
    "X-Test-Owner": "user_bob",
  });
  assert.equal((await store.read(String(plan.id)))?.owner, "user_alice");
  const bobPlan = await request("/api/plans", bob, "POST", input, 201, { "Idempotency-Key": key });
  assert.notEqual(bobPlan.id, plan.id);
  const aliceList = await request("/api/plans", alice);
  assert.deepEqual(
    (aliceList.data as Array<{ id: string }>).map((p) => p.id),
    [plan.id],
  );
  const path = "/api/plans/" + plan.id;
  await request(path, alice);
  await request(path, bob, "GET", undefined, 404, { "X-Test-Owner": "user_alice" });
  await request(path, bob, "PATCH", { title: "Spoofed", expectedRevision: 1 }, 404);
  await request(path, bob, "DELETE", undefined, 404);
  await request(
    path + "/state",
    bob,
    "PATCH",
    { requestId: randomUUID(), expectedRevision: 1, operation: { type: "set_applicant_role", role: "self" } },
    404,
  );
  for (const suffix of [
    "/messages",
    "/sources",
    "/navigator",
    "/evidence/nonexistent",
    "/explanations/" + randomUUID(),
  ])
    await request(path + suffix, bob, "GET", undefined, 404);
  await request(path + "/recovery", bob, "POST", { expectedRevision: 1, issue: "other", stepId: null }, 404);
  const chat = {
    requestId: randomUUID(),
    expectedRevision: 1,
    intent: "intake",
    message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: input.query }] },
  };
  await request(path + "/chat", bob, "POST", chat, 404);
  await request(
    path + "/intake",
    bob,
    "PATCH",
    {
      requestId: randomUUID(),
      expectedRevision: 1,
      operation: { type: "confirm" },
    },
    404,
  );
  await request(
    path + "/explanations",
    bob,
    "POST",
    { requestId: randomUUID(), expectedRevision: 1, evidenceId: "nonexistent" },
    404,
  );
  const accepted = await request(path + "/chat", alice, "POST", chat, 202);
  await request(String(accepted.statusUrl), bob, "GET", undefined, 404);
  await request(String(accepted.eventsUrl), bob, "GET", undefined, 404);
  await request(String(accepted.cancelUrl), bob, "POST", undefined, 404);
  await request(String(accepted.eventsUrl), undefined, "GET", undefined, 401);
  await request(String(accepted.cancelUrl), alice, "POST");
  const stream = await fetch(base + accepted.eventsUrl, {
    headers: { Authorization: `Bearer ${alice}` },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(stream.status, 200);
  assert.match(await stream.text(), /cancelled/);
  await request(path, alice, "DELETE");
});
