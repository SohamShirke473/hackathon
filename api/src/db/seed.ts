import { eq } from "drizzle-orm";
import { z } from "zod";
import { todos } from "../modules/todos/todo.schema.ts";
import { getDb } from "./client.ts";

const seedEnvSchema = z.object({
  SEED_CLERK_ID: z.string().min(1).default("demo_user_seed"),
});

/**
 * Demo seed — idempotent per SEED_CLERK_ID (clears that user's todos first).
 * Usage: SEED_CLERK_ID=user_xxx npm run db:seed  (needs DATABASE_URL in api/.env)
 * Seed your own Clerk user id so the demo todos show up right after sign-in.
 */
async function main() {
  const db = getDb();
  const { SEED_CLERK_ID: clerkId } = seedEnvSchema.parse(process.env);
  await db.delete(todos).where(eq(todos.clerkId, clerkId));
  const rows = [
    { clerkId, title: "Ship the demo", completed: false },
    { clerkId, title: "Wire Clerk auth", completed: true },
    { clerkId, title: "Add your own module", completed: false },
  ];
  await db.insert(todos).values(rows);
  console.log(`Seeded ${rows.length} todos for clerk_id=${clerkId}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
