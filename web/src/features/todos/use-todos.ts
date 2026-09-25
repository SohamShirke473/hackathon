import { useAuth } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { ApiClientError } from "../../lib/api-client.ts";
import { todoKeys } from "../../lib/query-client.ts";
import * as todosApi from "./todos.api.ts";
import type { CreateTodoInput, UpdateTodoInput } from "./todo.schema.ts";

/** 401 from the API means the session is dead: sign out and go to /sign-in. */
function useAuthErrorHandler() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return async (err: unknown): Promise<never> => {
    if (err instanceof ApiClientError && err.status === 401) {
      await signOut();
      navigate("/sign-in");
    }
    throw err;
  };
}

export function useTodos(completed?: boolean) {
  const { getToken, isSignedIn } = useAuth();
  const onAuthError = useAuthErrorHandler();
  return useQuery({
    queryKey: todoKeys.list(completed),
    queryFn: () => todosApi.listTodos(getToken, completed).catch(onAuthError),
    enabled: Boolean(isSignedIn),
  });
}

function useInvalidateTodos() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: todoKeys.all });
}

export function useCreateTodo() {
  const { getToken } = useAuth();
  const invalidate = useInvalidateTodos();
  return useMutation({
    mutationFn: (input: CreateTodoInput) => todosApi.createTodo(getToken, input),
    onSettled: invalidate,
  });
}

export function useUpdateTodo() {
  const { getToken } = useAuth();
  const invalidate = useInvalidateTodos();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateTodoInput }) =>
      todosApi.updateTodo(getToken, id, patch),
    onSettled: invalidate,
  });
}

export function useDeleteTodo() {
  const { getToken } = useAuth();
  const invalidate = useInvalidateTodos();
  return useMutation({
    mutationFn: (id: string) => todosApi.deleteTodo(getToken, id),
    onSettled: invalidate,
  });
}
