import { getAuth } from "@clerk/express";
import type { Request, Response } from "express";
import { ApiError } from "../../common/errors/ApiError.ts";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";
import * as service from "./todo.service.ts";
import type { CreateTodoBody, TodoListQuery, UpdateTodoBody } from "./todo.validation.ts";

function clerkIdOf(req: Request): string {
  // requireAuth runs before these handlers, so userId is present;
  // throw defensively so a route-mounting mistake can't leak cross-user data.
  const userId = getAuth(req).userId;
  if (!userId) throw ApiError.unauthorized();
  return userId;
}

export const listTodos = asyncHandler(async (req: Request, res: Response) => {
  // validate() already parsed query at runtime; Express types it as ParsedQs.
  const query = req.query as unknown as TodoListQuery;
  res.json(await service.listTodosService(clerkIdOf(req), query));
});

export const getTodo = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.getTodoService(clerkIdOf(req), req.params.id));
});

export const createTodo = asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json(await service.createTodoService(clerkIdOf(req), req.body as CreateTodoBody));
});

export const updateTodo = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.updateTodoService(clerkIdOf(req), req.params.id, req.body as UpdateTodoBody));
});

export const deleteTodo = asyncHandler(async (req: Request, res: Response) => {
  res.json(await service.deleteTodoService(clerkIdOf(req), req.params.id));
});
