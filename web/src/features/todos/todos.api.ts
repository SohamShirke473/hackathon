import { api, type TokenGetter } from "../../lib/api-client.ts";
import type { CreateTodoInput, TodosResponse, Todo, UpdateTodoInput } from "./todo.schema.ts";

export function listTodos(getToken: TokenGetter, completed?: boolean): Promise<TodosResponse> {
  const params = new URLSearchParams();
  if (completed !== undefined) params.set("completed", String(completed));
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return api<TodosResponse>(`/api/todos${query}`, getToken);
}

export function createTodo(getToken: TokenGetter, input: CreateTodoInput): Promise<Todo> {
  return api<Todo>("/api/todos", getToken, { method: "POST", body: input });
}

export function updateTodo(getToken: TokenGetter, id: string, patch: UpdateTodoInput): Promise<Todo> {
  return api<Todo>(`/api/todos/${id}`, getToken, { method: "PATCH", body: patch });
}

export function deleteTodo(getToken: TokenGetter, id: string): Promise<{ id: string }> {
  return api<{ id: string }>(`/api/todos/${id}`, getToken, { method: "DELETE" });
}
