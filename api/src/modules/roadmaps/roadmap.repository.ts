import { and, count, desc, eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client.ts";
import { messages, plans, type NewPlan } from "./roadmap.schema.ts";
import type { Roadmap } from "../knowledge/knowledge.types.ts";

export function createRoadmapRepository(database: typeof getDb = getDb) {
  const owner = (clerkUserId: string, id: string) =>
    and(eq(plans.clerkUserId, clerkUserId), eq(plans.id, id));
  return {
    async create(input: NewPlan) {
      const [plan] = await database().insert(plans).values(input).returning();
      return plan;
    },
    async list(clerkUserId: string, page: number, limit: number) {
      const db = database();
      const where = eq(plans.clerkUserId, clerkUserId);
      const [items, [{ total }]] = await Promise.all([
        db
          .select({
            id: plans.id,
            title: plans.title,
            revision: plans.revision,
            updatedAt: plans.updatedAt,
            procedureVersionId: sql<string>`${plans.graphJson}->'procedure'->>'versionId'`,
            progress: sql<Roadmap["evaluation"]["progress"]>`${plans.graphJson}->'evaluation'->'progress'`,
            dataMode: sql<Roadmap["dataMode"]>`${plans.graphJson}->>'dataMode'`,
          })
          .from(plans)
          .where(where)
          .orderBy(desc(plans.updatedAt), desc(plans.id))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(plans).where(where),
      ]);
      return { items, total: Number(total) };
    },
    async get(clerkUserId: string, id: string) {
      const [plan] = await database().select().from(plans).where(owner(clerkUserId, id)).limit(1);
      return plan ?? null;
    },
    async getMessages(clerkUserId: string, id: string) {
      // The join enforces ownership even if this method is called without get().
      const rows = await database()
        .select({ message: messages })
        .from(messages)
        .innerJoin(plans, eq(messages.planId, plans.id))
        .where(owner(clerkUserId, id))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(101);
      return {
        messages: rows
          .slice(0, 100)
          .map((row) => row.message)
          .reverse(),
        messagesTruncated: rows.length > 100,
      };
    },
    async updateProgress(clerkUserId: string, id: string, expectedRevision: number, graphJson: Roadmap) {
      // One conditional SQL update: supported by the existing stateless Neon HTTP driver.
      const [plan] = await database()
        .update(plans)
        .set({ graphJson, updatedAt: new Date(), revision: sql`${plans.revision} + 1` })
        .where(and(owner(clerkUserId, id), eq(plans.revision, expectedRevision)))
        .returning();
      return plan ?? null;
    },
    async delete(clerkUserId: string, id: string, expectedRevision: number) {
      const [plan] = await database()
        .delete(plans)
        .where(and(owner(clerkUserId, id), eq(plans.revision, expectedRevision)))
        .returning({ id: plans.id });
      return plan ?? null;
    },
  };
}

export type RoadmapRepository = ReturnType<typeof createRoadmapRepository>;
