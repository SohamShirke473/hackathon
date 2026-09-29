import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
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
const { AdminService } = await import("../src/modules/admin/service.ts");
const { MemoryAdminStore } = await import("../src/modules/admin/store.ts");
const { ADMIN_USER_IDS } = await import("../src/modules/admin/runtime.ts");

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

test("Admin API: auth gate, content CRUD, registry CRUD, optimistic locking, URL validation", async (t) => {
  const store = new MemoryAdminStore();
  const server = createApp({ adminService: new AdminService(store) }).listen(0, "127.0.0.1");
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
  ): Promise<Record<string, unknown>> {
    const response = await fetch(base + path, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = (await response.json()) as Record<string, unknown>;
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }

  const [adminId] = ADMIN_USER_IDS;
  const admin = token(adminId);
  const outsider = token("user_not_an_admin");

  await request("/api/admin/content", undefined, "GET", undefined, 401);
  await request("/api/admin/content", outsider, "GET", undefined, 403);

  const createInput = {
    url: "https://example.invalid/source",
    title: "Synthetic civic guide",
    content: "Synthetic example, not government advice.",
    tags: ["example"],
    fetchedAt: "2026-09-26T12:00:00Z",
  };
  const created = await request("/api/admin/content", admin, "POST", createInput, 201);
  assert.equal(created.reviewedAt, null);
  assert.equal(created.version, 0);

  const list = await request("/api/admin/content", admin);
  const summaries = list.data as Array<Record<string, unknown>>;
  assert.equal(summaries.length, 1);
  assert.equal("content" in summaries[0], false);

  const full = await request(`/api/admin/content/${created.id}`, admin);
  assert.equal(full.content, createInput.content);

  await request(`/api/admin/content/${created.id}`, admin, "PATCH", { expectedVersion: 99, title: "x" }, 409);
  const edited = await request(
    `/api/admin/content/${created.id}`,
    admin,
    "PATCH",
    { expectedVersion: 0, title: "Updated title" },
    200,
  );
  assert.equal(edited.title, "Updated title");
  assert.equal(edited.version, 1);

  const reviewed = await request(
    `/api/admin/content/${created.id}/review`,
    admin,
    "POST",
    { expectedVersion: 1, reviewed: true },
    200,
  );
  assert.notEqual(reviewed.reviewedAt, null);

  const reReviewed = await request(
    `/api/admin/content/${created.id}`,
    admin,
    "PATCH",
    { expectedVersion: 2, title: "Editing clears review" },
    200,
  );
  assert.equal(reReviewed.reviewedAt, null);

  await request(`/api/admin/content/${created.id}`, admin, "DELETE", { expectedVersion: 99 }, 409);
  await request(`/api/admin/content/${created.id}`, admin, "DELETE", { expectedVersion: 3 }, 200);
  await request(`/api/admin/content/${created.id}`, admin, "GET", undefined, 404);
  await request(`/api/admin/content/${created.id}`, admin, "DELETE", { expectedVersion: 0 }, 404);

  for (const badUrl of [
    "http://127.0.0.1/internal",
    "https://user:pass@example.invalid/x",
    "https://example.invalid:8443/x",
  ])
    await request("/api/admin/content", admin, "POST", { ...createInput, url: badUrl }, 400);

  await request("/api/admin/content?cursor=not-base64", admin, "GET", undefined, 400);
  await request("/api/admin/content?unknownField=1", admin, "GET", undefined, 400);

  const registryInput = {
    slug: "example-source",
    url: "https://example.invalid/portal/#/",
    authority: "official",
    description: "Synthetic source registry example",
  };
  const registryRow = await request("/api/admin/source-registry", admin, "POST", registryInput, 201);
  assert.equal(registryRow.version, 0);
  await request("/api/admin/source-registry", admin, "POST", registryInput, 409);

  const registryList = await request("/api/admin/source-registry?authority=official", admin);
  assert.ok((registryList.data as unknown[]).some((row) => (row as { slug: string }).slug === "example-source"));

  await request(
    `/api/admin/source-registry/${registryInput.slug}`,
    admin,
    "PATCH",
    { expectedVersion: 99, description: "x" },
    409,
  );
  const editedRegistry = await request(
    `/api/admin/source-registry/${registryInput.slug}`,
    admin,
    "PATCH",
    { expectedVersion: 0, description: "Updated description" },
    200,
  );
  assert.equal(editedRegistry.version, 1);

  await request(
    `/api/admin/source-registry/${registryInput.slug}`,
    admin,
    "DELETE",
    { expectedVersion: 1 },
    200,
  );
  await request(`/api/admin/source-registry/${registryInput.slug}`, admin, "GET", undefined, 404);
  await request("/api/admin/source-registry/missing-slug", admin, "DELETE", { expectedVersion: 0 }, 404);
});

test("Admin API: analytics endpoint is admin-gated and returns the injected summary", async (t) => {
  const summary = {
    totalPlans: 2,
    funnel: [{ key: "created", label: "Plan created", count: 2 }],
    topQueries: [{ text: "renew trade license", count: 2 }],
    topKeywords: [{ text: "license", count: 2 }],
    runIntents: [{ key: "generate", count: 2 }],
    runOutcomes: [{ key: "graph_updated", count: 2 }],
    contentGaps: [],
    generatedAt: new Date().toISOString(),
    period: { days: 30, start: "2026-09-01T00:00:00Z", end: "2026-09-30T00:00:00Z", timezone: "Asia/Kolkata", earliestRecord: null },
    activity: [], citations: { eligible: 0, cited: 0, percent: null },
    previous: { plans: 0, questions: 0, roadmaps: 0, citationPercent: null }, runStatuses: [],
  };
  const server = createApp({
    adminService: new AdminService(new MemoryAdminStore()),
    adminAnalytics: async (days) => ({ ...summary, period: { ...summary.period, days } }),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const [adminId] = ADMIN_USER_IDS;

  const unauthenticated = await fetch(`${base}/api/admin/analytics`);
  assert.equal(unauthenticated.status, 401);

  const forbidden = await fetch(`${base}/api/admin/analytics`, {
    headers: { Authorization: `Bearer ${token("user_not_an_admin")}` },
  });
  assert.equal(forbidden.status, 403);

  const ok = await fetch(`${base}/api/admin/analytics`, {
    headers: { Authorization: `Bearer ${token(adminId)}` },
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), summary);
  const headers = { Authorization: `Bearer ${token(adminId)}` };
  for (const days of ["7", "14", "90"]) {
    const response = await fetch(`${base}/api/admin/analytics?days=${days}`, { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as { period: { days: number } }).period.days, Number(days));
  }
  for (const query of ["days=0", "days=999999", "days=abc", "unexpected=1"]) {
    assert.equal((await fetch(`${base}/api/admin/analytics?${query}`, { headers })).status, 400);
  }
});
