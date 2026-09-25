import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export interface RequestWithId extends Request {
  id: string;
}

export function requestId(req: Request, res: Response, next: NextFunction) {
  const header = req.headers["x-request-id"];
  const id = Array.isArray(header) ? header[0] : (header ?? randomUUID());
  (req as RequestWithId).id = id;
  res.setHeader("x-request-id", id);
  next();
}
