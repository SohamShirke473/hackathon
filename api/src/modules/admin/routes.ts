import { Router, type Request } from "express";
import { z } from "zod";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";
import { CivicError } from "../civic/domain.ts";
import { AdminService } from "./service.ts";
import { slug, authority } from "./store.ts";
import type { AdminAnalytics } from "./analytics.ts";

const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(2000).optional(),
});
function decode(raw: string | undefined, scope: string): string | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString());
    if (value.scope !== scope || typeof value.after !== "string") throw new Error();
    return value.after;
  } catch {
    throw new CivicError(400, "VALIDATION_ERROR", "Invalid pagination cursor");
  }
}
function page<T>(rows: T[], limit: number, scope: string, key: (row: T) => string) {
  const data = rows.slice(0, limit);
  return {
    data,
    pagination: {
      limit,
      nextCursor:
        rows.length > limit
          ? Buffer.from(JSON.stringify({ scope, after: key(data.at(-1)!) })).toString("base64url")
          : null,
    },
  };
}
export function adminRouter(
  service: () => AdminService,
  admin: (req: Request) => string,
  analytics: (days: number) => Promise<AdminAnalytics>,
) {
  const router = Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      admin(req);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.param("contentId", (_req, _res, next, value) => {
    try {
      z.string().uuid().parse(value);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.param("slug", (_req, _res, next, value) => {
    try {
      slug.parse(value);
      next();
    } catch (error) {
      next(error);
    }
  });
  router.get(
    "/content",
    asyncHandler(async (req, res) => {
      const query = pagination
        .extend({ reviewed: z.enum(["true", "false"]).optional() })
        .strict()
        .parse(req.query);
      const scope = `content:${query.reviewed ?? "all"}`;
      const after = z.string().uuid().optional().parse(decode(query.cursor, scope));
      const rows = await service().store.listContent({
        limit: query.limit + 1,
        after,
        reviewed: query.reviewed === undefined ? undefined : query.reviewed === "true",
      });
      res.json(
        page(
          rows.map(({ content, ...summary }) => {
            void content;
            return summary;
          }),
          query.limit,
          scope,
          (row) => row.id,
        ),
      );
    }),
  );
  router.post(
    "/content",
    asyncHandler(async (req, res) => {
      const row = await service().createContent(req.body);
      res.status(201).location(`/api/admin/content/${row.id}`).json(row);
    }),
  );
  router.get(
    "/content/:contentId",
    asyncHandler(async (req, res) => {
      res.json(await service().getContent(req.params.contentId));
    }),
  );
  router.patch(
    "/content/:contentId",
    asyncHandler(async (req, res) => {
      res.json(await service().editContent(req.params.contentId, req.body));
    }),
  );
  router.delete(
    "/content/:contentId",
    asyncHandler(async (req, res) => {
      res.json(await service().removeContent(req.params.contentId, req.body));
    }),
  );
  router.post(
    "/content/:contentId/review",
    asyncHandler(async (req, res) => {
      res.json(await service().reviewContent(req.params.contentId, req.body));
    }),
  );
  router.get(
    "/analytics",
    asyncHandler(async (req, res) => {
      const { days } = z.object({ days: z.enum(["7", "14", "30", "90"]).default("30") }).strict().parse(req.query);
      res.json(await analytics(Number(days)));
    }),
  );
  router.get(
    "/source-registry",
    asyncHandler(async (req, res) => {
      const query = pagination.extend({ authority: authority.optional() }).strict().parse(req.query);
      const scope = `registry:${query.authority ?? "all"}`;
      const after = slug.optional().parse(decode(query.cursor, scope));
      const rows = await service().store.listRegistry({
        limit: query.limit + 1,
        after,
        authority: query.authority,
      });
      res.json(page(rows, query.limit, scope, (row) => row.slug));
    }),
  );
  router.post(
    "/source-registry",
    asyncHandler(async (req, res) => {
      const row = await service().createRegistry(req.body);
      res.status(201).location(`/api/admin/source-registry/${row.slug}`).json(row);
    }),
  );
  router.get(
    "/source-registry/:slug",
    asyncHandler(async (req, res) => {
      res.json(await service().getRegistry(req.params.slug));
    }),
  );
  router.patch(
    "/source-registry/:slug",
    asyncHandler(async (req, res) => {
      res.json(await service().editRegistry(req.params.slug, req.body));
    }),
  );
  router.delete(
    "/source-registry/:slug",
    asyncHandler(async (req, res) => {
      res.json(await service().removeRegistry(req.params.slug, req.body));
    }),
  );
  return router;
}
