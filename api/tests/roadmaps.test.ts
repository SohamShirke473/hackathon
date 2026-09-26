import "./setup.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { AddressInfo } from "node:net";
import express, { type Request } from "express";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { count } from "drizzle-orm";
import { ApiError } from "../src/common/errors/ApiError.ts";
import { errorHandler } from "../src/common/middleware/errorHandler.ts";
import type { getDb } from "../src/db/client.ts";
import { definitionSchema } from "../src/modules/knowledge/knowledge.types.ts";
import fixture from "../src/modules/knowledge/fixtures/roadmap.synthetic.json" with { type: "json" };
import { createRoadmapRepository } from "../src/modules/roadmaps/roadmap.repository.ts";
import { createRoadmapService } from "../src/modules/roadmaps/roadmap.service.ts";
import { createRoadmapRouter } from "../src/modules/roadmaps/roadmap.routes.ts";
import { messages, plans } from "../src/modules/roadmaps/roadmap.schema.ts";
import { content } from "../src/modules/content/content.schema.ts";

test("roadmap HTTP routes against PostgreSQL, with test-only identities", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  for (const migration of ["0000_awesome_triton.sql", "0001_roadmaps.sql"]) {
    await pg.exec(await readFile(new URL(`../drizzle/${migration}`, import.meta.url), "utf8"));
  }
  const db = drizzle(pg);
  // Exercise the production repository SQL using PGlite's PostgreSQL engine instead of Neon HTTP transport.
  const repository = createRoadmapRepository(() => db as unknown as ReturnType<typeof getDb>);
  let allowRegistryLookup = true;
  const service = createRoadmapService(repository, (id) => {
    if (!allowRegistryLookup || id !== "proc_demo_v1")
      throw ApiError.notFound("No supported procedure version found");
    return definitionSchema.strip().parse(fixture.roadmapPreview);
  });
  const identities = new WeakMap<Request, string>();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/roadmaps",
    createRoadmapRouter(service, {
      middleware(req, _res, next) {
        const id = req.get("x-test-owner");
        if (!id) {
          next(ApiError.unauthorized());
          return;
        }
        identities.set(req, id);
        next();
      },
      ownerOf(req) {
        const id = identities.get(req);
        if (!id) throw ApiError.unauthorized();
        return id;
      },
    }),
  );
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/roadmaps`;
  // HTTP JSON is unknown; each scenario first checks status, then asserts its expected response fields.
  type ResponseBody = Awaited<ReturnType<typeof service.get>> & Awaited<ReturnType<typeof service.list>>;
  const request = async (method: string, path = "", body?: unknown, owner = "user_a") => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(owner ? { "x-test-owner": owner } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      body: (response.status === 204 ? {} : await response.json()) as ResponseBody,
    };
  };
  const create = {
    procedureVersionId: "proc_demo_v1",
    answers: { needsExtra: false },
    declaredRequirementIds: ["req_a"],
  };
  let planId = "";

  await t.test("all five endpoints require an authenticated identity", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    for (const [method, path, body] of [
      ["GET", "", undefined],
      ["POST", "", create],
      ["GET", `/${id}`, undefined],
      ["PATCH", `/${id}/progress`, {}],
      ["DELETE", `/${id}`, { expectedRevision: 1 }],
    ] as const)
      assert.equal((await request(method, path, body, "")).status, 401);
  });

  await t.test("creates a server-evaluated roadmap and reloads its snapshot", async () => {
    const response = await request("POST", "", create);
    assert.equal(response.status, 201);
    planId = response.body.id;
    assert.equal(response.body.revision, 1);
    assert.equal(response.body.roadmap.dataMode, "synthetic");
    assert.equal(response.body.roadmap.evaluation.progress.total, 3);
    assert.deepEqual(response.body.messages, []);
    const reloaded = await request("GET", `/${planId}`);
    assert.deepEqual(reloaded.body, response.body);
    assert.equal("clerkUserId" in response.body, false);
  });

  await t.test(
    "rejects spoofed owners, client graphs, unsupported versions and malformed inputs",
    async () => {
      for (const body of [
        { ...create, clerkUserId: "user_b" },
        { ...create, graphJson: {} },
        { ...create, answers: { needsExtra: "false" } },
        { ...create, answers: { wrong: true } },
        { ...create, declaredRequirementIds: ["nonexistent"] },
        { ...create, completedStepIds: ["step_submit"] },
      ])
        assert.equal((await request("POST", "", body)).status, 400);
      assert.equal((await request("POST", "", { ...create, procedureVersionId: "unknown" })).status, 404);
      assert.equal((await request("GET", "/not-a-uuid")).status, 400);
      assert.equal((await request("GET", "?page=invalid")).status, 400);
      assert.equal((await request("GET", "?limit=101")).status, 400);
    },
  );

  await t.test("scopes lists, individual records, progress and deletion to their owner", async () => {
    const own = await request("GET");
    assert.equal(own.body.meta.total, 1);
    assert.equal(own.body.data[0].id, planId);
    assert.equal((await request("GET", "", undefined, "user_b")).body.meta.total, 0);
    assert.equal((await request("GET", `/${planId}`, undefined, "user_b")).status, 404);
    assert.equal(
      (
        await request(
          "PATCH",
          `/${planId}/progress`,
          {
            expectedRevision: 1,
            operation: { type: "set_step_completed", stepId: "step_prepare", completed: true },
          },
          "user_b",
        )
      ).status,
      404,
    );
    assert.equal((await request("DELETE", `/${planId}`, { expectedRevision: 1 }, "user_b")).status, 404);
  });

  await t.test("returns persisted messages only to the plan owner", async () => {
    await db
      .insert(messages)
      .values({
        planId,
        role: "assistant",
        content: "Synthetic saved message",
        sourceCitations: ["ev_demo"],
      });
    const result = await request("GET", `/${planId}`);
    assert.equal(result.body.messages[0].content, "Synthetic saved message");
    assert.deepEqual(result.body.messages[0].sourceCitations, ["ev_demo"]);
    assert.equal(result.body.messagesTruncated, false);
    assert.deepEqual(await repository.getMessages("user_b", planId), {
      messages: [],
      messagesTruncated: false,
    });
  });

  await t.test("an atomic revision check permits only one concurrent update", async () => {
    const body = {
      expectedRevision: 1,
      operation: { type: "set_step_completed", stepId: "step_prepare", completed: true },
    };
    const responses = await Promise.all([
      request("PATCH", `/${planId}/progress`, body),
      request("PATCH", `/${planId}/progress`, body),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
    const result = await request("GET", `/${planId}`);
    assert.equal(result.body.revision, 2);
    assert.deepEqual(result.body.roadmap.evaluation.nextActionIds, ["step_attachment", "step_submit"]);
    assert.equal(result.body.roadmap.evaluation.progress.percent, 33);
  });

  await t.test(
    "updates use the saved definition, retain downstream completion, and flag reversal",
    async () => {
      allowRegistryLookup = false;
      assert.equal(
        (
          await request("PATCH", `/${planId}/progress`, {
            expectedRevision: 2,
            operation: { type: "set_step_completed", stepId: "step_submit", completed: true },
          })
        ).status,
        200,
      );
      const reversed = await request("PATCH", `/${planId}/progress`, {
        expectedRevision: 3,
        operation: { type: "set_step_completed", stepId: "step_prepare", completed: false },
      });
      assert.equal(reversed.status, 200);
      assert.deepEqual(reversed.body.roadmap.state.completedStepIds, ["step_submit"]);
      assert.equal(reversed.body.roadmap.evaluation.progress.completed, 1);
      assert.equal(reversed.body.roadmap.evaluation.warnings[0].code, "INCONSISTENT_COMPLETION");
    },
  );

  await t.test("answer and declaration updates validate the pinned procedure", async () => {
    assert.equal(
      (
        await request("PATCH", `/${planId}/progress`, {
          expectedRevision: 4,
          operation: { type: "set_step_completed", stepId: "step_extra", completed: true },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("PATCH", `/${planId}/progress`, {
          expectedRevision: 4,
          operation: { type: "set_requirement_available", requirementId: "fake", available: false },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("PATCH", `/${planId}/progress`, {
          expectedRevision: 4,
          operation: { type: "set_answer", questionId: "needsExtra", value: "wrong" },
        })
      ).status,
      400,
    );
    const unknown = await request("PATCH", `/${planId}/progress`, {
      expectedRevision: 4,
      operation: { type: "set_answer", questionId: "needsExtra", value: null },
    });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.body.roadmap.evaluation.progress.provisional, true);
    assert.equal(
      (
        await request("PATCH", `/${planId}/progress`, {
          expectedRevision: 5,
          operation: { type: "set_requirement_available", requirementId: "req_a", available: false },
        })
      ).status,
      200,
    );
  });

  await t.test("delete checks revision and cascades to messages", async () => {
    assert.equal((await request("DELETE", `/${planId}`, { expectedRevision: 1 })).status, 409);
    assert.equal((await request("DELETE", `/${planId}`, { expectedRevision: 6 })).status, 204);
    assert.equal((await request("GET", `/${planId}`)).status, 404);
    assert.equal((await request("DELETE", `/${planId}`, { expectedRevision: 6 })).status, 404);
    assert.equal((await db.select({ total: count() }).from(messages))[0].total, 0);
    assert.equal((await db.select({ total: count() }).from(plans))[0].total, 0);
  });

  await t.test("the migration retains todos and stores content without an AI dependency", async () => {
    await pg.query("INSERT INTO todos (clerk_id, title) VALUES ($1, $2)", [
      "user_a",
      "Preserved template table",
    ]);
    assert.equal((await pg.query("SELECT title FROM todos")).rows.length, 1);
    const [source] = await db
      .insert(content)
      .values({
        url: "https://example.invalid/fixture",
        title: "Synthetic source",
        content: "Development fixture only",
        fetchedAt: new Date(),
        tags: ["synthetic"],
      })
      .returning();
    assert.equal(source.reviewedAt, null);
    assert.deepEqual(source.tags, ["synthetic"]);
  });
});
