import { Router, type Request, type RequestHandler } from "express";
import { requireAuth } from "../../common/middleware/requireAuth.ts";
import { validate } from "../../common/middleware/validate.ts";
import { clerkOwner, createRoadmapController } from "./roadmap.controller.ts";
import { createRoadmapService } from "./roadmap.service.ts";
import {
  createRoadmapBodySchema,
  deleteRoadmapBodySchema,
  progressBodySchema,
  roadmapIdParamsSchema,
  roadmapListQuerySchema,
} from "./roadmap.validation.ts";

// Explicit dependency injection permits isolated HTTP tests; production always uses Clerk.
export function createRoadmapRouter(
  service = createRoadmapService(),
  auth: { middleware: RequestHandler; ownerOf: (req: Request) => string } = {
    middleware: requireAuth,
    ownerOf: clerkOwner,
  },
) {
  const router = Router();
  const controller = createRoadmapController(service, auth.ownerOf);
  router.use(auth.middleware);
  router.post("/", validate({ body: createRoadmapBodySchema }), controller.create);
  router.get("/", validate({ query: roadmapListQuerySchema }), controller.list);
  router.get("/:id", validate({ params: roadmapIdParamsSchema }), controller.get);
  router.patch(
    "/:id/progress",
    validate({ params: roadmapIdParamsSchema, body: progressBodySchema }),
    controller.updateProgress,
  );
  router.delete(
    "/:id",
    validate({ params: roadmapIdParamsSchema, body: deleteRoadmapBodySchema }),
    controller.delete,
  );
  return router;
}

export const roadmapRouter = createRoadmapRouter();
