import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button.tsx";
import { createTodoSchema, type CreateTodoInput } from "../features/todos/todo.schema.ts";
import { useCreateTodo, useDeleteTodo, useTodos, useUpdateTodo } from "../features/todos/use-todos.ts";

type Filter = "all" | "active" | "done";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "All", value: "all" },
  { label: "Active", value: "active" },
  { label: "Done", value: "done" },
];

export function TodosPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const completed = filter === "all" ? undefined : filter === "done";
  const { data, isPending, isError, error } = useTodos(completed);
  const createTodo = useCreateTodo();
  const updateTodo = useUpdateTodo();
  const deleteTodo = useDeleteTodo();

  const form = useForm<CreateTodoInput>({
    resolver: zodResolver(createTodoSchema),
    defaultValues: { title: "" },
  });

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-2"
        onSubmit={form.handleSubmit((values) =>
          createTodo.mutate(values, { onSuccess: () => form.reset() })
        )}
      >
        <div className="flex gap-2">
          <input
            {...form.register("title")}
            placeholder="What needs doing?"
            className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <Button type="submit" disabled={createTodo.isPending}>
            Add
          </Button>
        </div>
        {form.formState.errors.title && (
          <p className="text-sm text-destructive">{form.formState.errors.title.message}</p>
        )}
      </form>

      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            type="button"
            variant={filter === f.value ? "default" : "outline"}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {isPending && <p className="text-sm text-muted-foreground">Loading todos…</p>}
      {isError && <p className="text-sm text-destructive">{(error as Error).message}</p>}
      {data && data.data.length === 0 && (
        <p className="text-sm text-muted-foreground">No todos yet.</p>
      )}

      <ul className="flex flex-col gap-2">
        {data?.data.map((todo) => (
          <li
            key={todo.id}
            className="flex items-center gap-3 rounded-md border p-3 text-sm"
          >
            <input
              type="checkbox"
              checked={todo.completed}
              onChange={(e) => updateTodo.mutate({ id: todo.id, patch: { completed: e.target.checked } })}
              className="h-4 w-4 accent-primary"
            />
            <span className={todo.completed ? "flex-1 line-through text-muted-foreground" : "flex-1"}>
              {todo.title}
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={() => deleteTodo.mutate(todo.id)}
              disabled={deleteTodo.isPending}
            >
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
