import { Router, type Request } from "express";
import { z } from "zod";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";
import { CivicError, parse } from "./domain.ts";
import { evaluate, navigator, recover } from "./graph.ts";
import { CivicService, terminal } from "./service.ts";
import { pipePlanChat } from "./chat-stream.ts";
import { refreshDocuments } from "./documents.ts";
import type {
  ChatInput,
  CreatePlanInput,
  ExplanationInput,
  IntakeInput,
  RecoveryInput,
  Source,
  StateInput,
  UpdatePlanInput,
} from "./contracts.ts";

type Owner = (req: Request) => string;
const uuid = z.string().uuid();
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});
function page<T>(
  values: T[],
  query: { limit: number; cursor?: string },
  identity: (x: T) => string,
  context: string,
) {
  let offset = 0;
  if (query.cursor) {
    try {
      const cursor = JSON.parse(Buffer.from(query.cursor, "base64url").toString());
      if (cursor.context !== context) throw new Error();
      offset = values.findIndex((x) => identity(x) === cursor.last) + 1;
      if (!offset) throw new Error();
    } catch {
      throw new CivicError(400, "VALIDATION_ERROR", "Invalid pagination cursor");
    }
  }
  const data = values.slice(offset, offset + query.limit),
    hasMore = offset + data.length < values.length;
  return {
    data,
    pagination: {
      limit: query.limit,
      nextCursor: hasMore
        ? Buffer.from(JSON.stringify({ context, last: identity(data.at(-1)!) })).toString("base64url")
        : null,
    },
  };
}
export function civicRouter(service: () => CivicService, owner: Owner) {
  const router = Router();
  const documentRefreshes = new Map<string, ReturnType<typeof refreshDocuments>>();
  router.use((req, _res, next) => {
    try {
      owner(req);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.param("planId", (_req, _res, next, value) => {
    try {
      uuid.parse(value);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.param("runId", (_req, _res, next, value) => {
    try {
      uuid.parse(value);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const key = uuid.parse(req.header("Idempotency-Key"));
      const plan = await service().create(
        owner(req),
        key,
        parse<CreatePlanInput>("CreatePlanInput", req.body),
      );
      res.status(201).location(`/api/plans/${plan.id}`).json(plan);
    }),
  );
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const plans = (await service().store.list(owner(req)))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
      const result = page(plans, pagination.parse(req.query), (p) => p.id, `plans:${owner(req)}`);
      res.json({
        ...result,
        data: result.data.map((p) => ({
          id: p.id,
          title: p.title,
          state: p.state,
          revision: p.revision,
          activeRunId: p.activeRunId,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          procedureVersionId: p.procedureVersionId,
          jurisdictionId: p.jurisdictionId,
          progress: evaluate(p.graphJson).evaluation.progress,
          procedureTitle: p.graphJson.procedure?.title ?? null,
        })),
      });
    }),
  );
  router.get(
    "/:planId",
    asyncHandler(async (req, res) => res.json((await service().get(owner(req), req.params.planId)).plan)),
  );
  router.patch(
    "/:planId",
    asyncHandler(async (req, res) =>
      res.json(
        await service().rename(
          owner(req),
          req.params.planId,
          parse<UpdatePlanInput>("UpdatePlanInput", req.body),
        ),
      ),
    ),
  );
  router.delete(
    "/:planId",
    asyncHandler(async (req, res) => res.json(await service().remove(owner(req), req.params.planId))),
  );
  router.patch(
    "/:planId/state",
    asyncHandler(async (req, res) =>
      res.json(
        await service().state(owner(req), req.params.planId, parse<StateInput>("StateInput", req.body)),
      ),
    ),
  );
  router.post(
    "/:planId/chat-stream",
    asyncHandler(async (req, res) => {
      const input = parse<ChatInput>("ChatInput", req.body);
      if (input.intent !== "ask") throw new CivicError(400, "VALIDATION_ERROR", "Use the research endpoint for this intent");
      const who = owner(req);
      const accepted = await service().start(who, req.params.planId, input);
      await pipePlanChat(service(), who, req.params.planId, accepted.runId, res);
    }),
  );
  router.get(
    "/:planId/chat-stream",
    asyncHandler(async (req, res) => {
      await pipePlanChat(service(), owner(req), req.params.planId, uuid.parse(req.query.runId), res);
    }),
  );
  router.post(
    "/:planId/chat",
    asyncHandler(async (req, res) => {
      const accepted = await service().start(
        owner(req),
        req.params.planId,
        parse<ChatInput>("ChatInput", req.body),
      );
      res.status(202).location(accepted.statusUrl).json(accepted);
    }),
  );
  router.patch(
    "/:planId/intake",
    asyncHandler(async (req, res) =>
      res.json(
        await service().intake(owner(req), req.params.planId, parse<IntakeInput>("IntakeInput", req.body)),
      ),
    ),
  );
  router.get(
    "/:planId/messages",
    asyncHandler(async (req, res) => {
      const record = await service().get(owner(req), req.params.planId);
      const result = page(
        [...record.messages].reverse(),
        pagination.parse(req.query),
        (m) => m.id,
        `messages:${record.plan.id}`,
      );
      result.data.reverse();
      res.json(result);
    }),
  );
  router.get(
    "/:planId/sources",
    asyncHandler(async (req, res) => {
      const filters = z
        .object({ revision: z.coerce.number().int().positive().optional(), runId: uuid.optional() })
        .parse(req.query);
      if (filters.revision && filters.runId)
        throw new CivicError(400, "VALIDATION_ERROR", "revision and runId are mutually exclusive");
      const r = await service().get(owner(req), req.params.planId);
      if (filters.runId && !r.runs[filters.runId]) throw new CivicError(404, "NOT_FOUND", "Run not found");
      const revision = filters.revision ?? r.plan.revision;
      if (!filters.runId && !r.snapshots[String(revision)])
        throw new CivicError(404, "NOT_FOUND", "Revision not found");
      const sources = filters.runId
        ? r.runs[filters.runId].sources
        : (r.sourcesByRevision[String(revision)] ?? []);
      const publicSources = sources
        .map((s) => {
          const { markdown, versionId, ...source } = s;
          void markdown;
          void versionId;
          return parse<Source>("Source", source);
        })
        .sort((a, b) => a.id.localeCompare(b.id));
      res.json(
        page(
          publicSources,
          pagination.parse(req.query),
          (s) => s.id,
          `sources:${r.plan.id}:${filters.runId ?? revision}`,
        ),
      );
    }),
  );
  router.get(
    "/:planId/navigator",
    asyncHandler(async (req, res) => {
      const r = await service().get(owner(req), req.params.planId);
      const selected = z.string().optional().parse(req.query.stepId);
      const view = navigator(r.plan.id, r.plan.revision, r.plan.graphJson, selected);
      if (r.plan.state === "draft") {
        const latest = Object.values(r.runs)
          .filter((x) => x.run.resolution)
          .sort((a, b) => b.run.createdAt.localeCompare(a.run.createdAt))[0]?.run.resolution;
        if (latest) {
          view.status = latest.status;
          view.questions = latest.questions;
        }
      }
      res.json(parse("Navigator", view));
    }),
  );
  router.get(
    "/:planId/evidence/:evidenceId",
    asyncHandler(async (req, res) => {
      const r = await service().get(owner(req), req.params.planId),
        e = r.plan.graphJson.evidence.find((e) => e.id === req.params.evidenceId);
      if (!e) throw new CivicError(404, "NOT_FOUND", "Evidence not found");
      res.json(e);
    }),
  );
  router.post(
    "/:planId/explanations",
    asyncHandler(async (req, res) => {
      const accepted = await service().start(
        owner(req),
        req.params.planId,
        parse<ExplanationInput>("ExplanationInput", req.body),
        "explanation",
      );
      res.status(202).location(accepted.statusUrl).json(accepted);
    }),
  );
  router.get(
    "/:planId/explanations/:explanationId",
    asyncHandler(async (req, res) => {
      uuid.parse(req.params.explanationId);
      const r = await service().get(owner(req), req.params.planId),
        e = r.explanations[req.params.explanationId];
      if (!e) throw new CivicError(404, "NOT_FOUND", "Explanation not found");
      res.json(e);
    }),
  );
  router.post(
    "/:planId/recovery",
    asyncHandler(async (req, res) => {
      const input = parse<RecoveryInput>("RecoveryInput", req.body),
        r = await service().get(owner(req), req.params.planId);
      if (input.expectedRevision !== r.plan.revision)
        throw new CivicError(409, "REVISION_CONFLICT", "Reload the current plan");
      res.json(parse("Recovery", recover(r.plan.id, r.plan.revision, r.plan.graphJson, input)));
    }),
  );
  router.post("/:planId/documents/refresh", asyncHandler(async (req, res) => {
    const input = z.object({ expectedRevision: z.number().int().positive(), stepId: z.string().min(1).max(200) }).strict().parse(req.body);
    const who = owner(req);
    const key = `${who}:${req.params.planId}:${input.expectedRevision}:${input.stepId}`;
    let pending = documentRefreshes.get(key);
    if (!pending) {
      pending = refreshDocuments(service(), who, req.params.planId, input.expectedRevision, input.stepId);
      documentRefreshes.set(key, pending);
    }
    try { res.json(await pending); }
    finally { if (documentRefreshes.get(key) === pending) documentRefreshes.delete(key); }
  }));
  router.get(
    "/:planId/runs/:runId",
    asyncHandler(async (req, res) =>
      res.json((await service().run(owner(req), req.params.planId, req.params.runId)).run),
    ),
  );
  router.post(
    "/:planId/runs/:runId/cancel",
    asyncHandler(async (req, res) =>
      res.json(await service().cancel(owner(req), req.params.planId, req.params.runId)),
    ),
  );
  router.get(
    "/:planId/runs/:runId/events",
    asyncHandler(async (req, res) => {
      const after =
        req.query.after === undefined
          ? undefined
          : z.coerce.number().int().nonnegative().parse(req.query.after);
      const header = req.header("Last-Event-ID");
      const headerCursor =
        header === undefined ? undefined : z.coerce.number().int().nonnegative().parse(header);
      if (after !== undefined && headerCursor !== undefined && after !== headerCursor)
        throw new CivicError(400, "VALIDATION_ERROR", "Event cursors disagree");
      let cursor = after ?? headerCursor;
      const who = owner(req);
      let record = await service().run(who, req.params.planId, req.params.runId);
      const last = record.events.at(-1)?.sequence ?? 1,
        first = record.events[0]?.sequence ?? 1;
      if (cursor !== undefined && cursor > last)
        throw new CivicError(400, "VALIDATION_ERROR", "Future event cursor");
      if (cursor !== undefined && cursor < first - 1)
        throw new CivicError(410, "EVENT_CURSOR_EXPIRED", "Reload saved resources and reconnect");
      res.status(200).set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      let closed = false;
      res.on("close", () => {
        closed = true;
      });
      const write = (event: { sequence: number; type: string; data: unknown }) =>
        res.write(`id: ${event.sequence}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      if (cursor === undefined) {
        cursor = last;
        write({ sequence: last, type: "snapshot", data: record.run });
      }
      let ticks = 0;
      while (!closed) {
        for (const event of record.events.filter((e) => e.sequence > cursor!)) {
          write(event);
          cursor = event.sequence;
        }
        if (terminal(record.run)) {
          res.end();
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (closed) break;
        if (++ticks % 7 === 0) res.write(": heartbeat\n\n");
        try {
          record = await service().run(who, req.params.planId, req.params.runId);
        } catch {
          res.end();
          break;
        }
      }
    }),
  );
  return router;
}
