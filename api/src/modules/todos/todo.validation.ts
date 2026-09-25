import { z } from "zod";
import { paginationQuerySchema } from "../../common/utils/pagination.ts";

export const createTodoBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
});

export const updateTodoBodySchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => v.title !== undefined || v.completed !== undefined, {
    message: "Nothing to update",
  });

export const todoIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const todoListQuerySchema = paginationQuerySchema.extend({
  completed: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export type CreateTodoBody = z.infer<typeof createTodoBodySchema>;
export type UpdateTodoBody = z.infer<typeof updateTodoBodySchema>;
export type TodoListQuery = z.infer<typeof todoListQuerySchema>;
