import { Router } from "express";
import { requireAuth } from "../../common/middleware/requireAuth.ts";
import { validate } from "../../common/middleware/validate.ts";
import * as controller from "./todo.controller.ts";
import {
  createTodoBodySchema,
  todoIdParamsSchema,
  todoListQuerySchema,
  updateTodoBodySchema,
} from "./todo.validation.ts";

export const todoRouter = Router();

// All todo routes require a Clerk session; data is always scoped to that user
todoRouter.use(requireAuth);

todoRouter.get("/", validate({ query: todoListQuerySchema }), controller.listTodos);
todoRouter.get("/:id", validate({ params: todoIdParamsSchema }), controller.getTodo);
todoRouter.post("/", validate({ body: createTodoBodySchema }), controller.createTodo);
todoRouter.patch("/:id", validate({ params: todoIdParamsSchema, body: updateTodoBodySchema }), controller.updateTodo);
todoRouter.delete("/:id", validate({ params: todoIdParamsSchema }), controller.deleteTodo);
