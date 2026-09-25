import type { NextFunction, Request, Response } from "express";
import { z, type ZodTypeAny } from "zod";
import { ApiError } from "../errors/ApiError.ts";

type Schemas = {
  params?: ZodTypeAny;
  query?: ZodTypeAny;
  body?: ZodTypeAny;
};

export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.params) req.params = schemas.params.parse(req.params) as typeof req.params;
      if (schemas.query) req.query = schemas.query.parse(req.query) as typeof req.query;
      if (schemas.body) req.body = schemas.body.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        next(ApiError.badRequest("Validation failed", err.issues));
        return;
      }
      next(err);
    }
  };
}
