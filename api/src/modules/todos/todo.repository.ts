import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { getDb } from "../../db/client.ts";
import { todos, type NewTodo } from "./todo.schema.ts";

function owner(clerkId: string, id?: string): SQL | undefined {
  const conds = [eq(todos.clerkId, clerkId)];
  if (id) conds.push(eq(todos.id, id));
  return and(...conds);
}

export async function listTodos(clerkId: string, page: number, limit: number, completed?: boolean) {
  const db = getDb();
  const offset = (page - 1) * limit;
  const conds = [owner(clerkId)];
  if (completed !== undefined) conds.push(eq(todos.completed, completed));
  const where = and(...conds);
  const [items, [{ value: total }]] = await Promise.all([
    db.select().from(todos).where(where).orderBy(desc(todos.createdAt)).limit(limit).offset(offset),
    db.select({ value: count() }).from(todos).where(where),
  ]);
  return { items, total: Number(total) };
}

export async function getTodoById(clerkId: string, id: string) {
  const db = getDb();
  const rows = await db.select().from(todos).where(owner(clerkId, id)).limit(1);
  return rows[0] ?? null;
}

export async function createTodo(input: NewTodo) {
  const db = getDb();
  const rows = await db.insert(todos).values(input).returning();
  return rows[0];
}

export async function updateTodo(clerkId: string, id: string, patch: Partial<Pick<NewTodo, "title" | "completed">>) {
  const db = getDb();
  const rows = await db
    .update(todos)
    .set({ ...patch, updatedAt: new Date() })
    .where(owner(clerkId, id))
    .returning();
  return rows[0] ?? null;
}

export async function deleteTodo(clerkId: string, id: string) {
  const db = getDb();
  const rows = await db.delete(todos).where(owner(clerkId, id)).returning({ id: todos.id });
  return rows[0] ?? null;
}
