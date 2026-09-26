import { getAuth } from "@clerk/express";
import type { Request, Response } from "express";
import { ApiError } from "../../common/errors/ApiError.ts";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";
import type { RoadmapService } from "./roadmap.service.ts";
import type { CreateRoadmapBody, ProgressBody, RoadmapListQuery } from "./roadmap.validation.ts";

export function clerkOwner(req: Request): string {
  const userId = getAuth(req).userId;
  if (!userId) throw ApiError.unauthorized();
  return userId;
}

export function createRoadmapController(
  service: RoadmapService,
  ownerOf: (req: Request) => string = clerkOwner,
) {
  return {
    create: asyncHandler(async (req: Request, res: Response) => {
      res.status(201).json(await service.create(ownerOf(req), req.body as CreateRoadmapBody));
    }),
    list: asyncHandler(async (req: Request, res: Response) => {
      res.json(await service.list(ownerOf(req), req.query as unknown as RoadmapListQuery));
    }),
    get: asyncHandler(async (req: Request, res: Response) => {
      res.json(await service.get(ownerOf(req), req.params.id));
    }),
    updateProgress: asyncHandler(async (req: Request, res: Response) => {
      res.json(await service.updateProgress(ownerOf(req), req.params.id, req.body as ProgressBody));
    }),
    delete: asyncHandler(async (req: Request, res: Response) => {
      await service.delete(ownerOf(req), req.params.id, req.body.expectedRevision);
      res.status(204).end();
    }),
  };
}
