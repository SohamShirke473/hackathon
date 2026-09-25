// API contract mirror — keep in sync with api/src/modules/todos/todo.validation.ts
// (createTodoBodySchema / updateTodoBodySchema). No packages/* by design;
// this file is the single source of truth for the web side.
import { z } from "zod";

export const todoSchema = z.object({
  id: z.string().uuid(),
  clerkId: z.string(),
  title: z.string(),
  completed: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Todo = z.infer<typeof todoSchema>;

export const createTodoSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
});

export type CreateTodoInput = z.infer<typeof createTodoSchema>;

export const updateTodoSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  completed: z.boolean().optional(),
});

export type UpdateTodoInput = z.infer<typeof updateTodoSchema>;

export const todosResponseSchema = z.object({
  data: z.array(todoSchema),
  meta: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});

export type TodosResponse = z.infer<typeof todosResponseSchema>;
