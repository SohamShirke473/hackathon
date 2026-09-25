import { ApiError } from "../../common/errors/ApiError.ts";
import { paginate } from "../../common/utils/pagination.ts";
import * as repo from "./todo.repository.ts";
import type { CreateTodoBody, TodoListQuery, UpdateTodoBody } from "./todo.validation.ts";

export async function listTodosService(clerkId: string, query: TodoListQuery) {
  const { items, total } = await repo.listTodos(clerkId, query.page, query.limit, query.completed);
  return paginate(items, total, query.page, query.limit);
}

export async function getTodoService(clerkId: string, id: string) {
  const todo = await repo.getTodoById(clerkId, id);
  if (!todo) throw ApiError.notFound("Todo not found");
  return todo;
}

export async function createTodoService(clerkId: string, input: CreateTodoBody) {
  return repo.createTodo({ ...input, clerkId });
}

export async function updateTodoService(clerkId: string, id: string, patch: UpdateTodoBody) {
  const todo = await repo.updateTodo(clerkId, id, patch);
  if (!todo) throw ApiError.notFound("Todo not found");
  return todo;
}

export async function deleteTodoService(clerkId: string, id: string) {
  const todo = await repo.deleteTodo(clerkId, id);
  if (!todo) throw ApiError.notFound("Todo not found");
  return todo;
}
