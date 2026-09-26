import { sql } from "drizzle-orm";
import {
  check,
  boolean,
  index,
  unique,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { Roadmap } from "../modules/health/knowledge/knowledge.types.ts";
import type { RecordState } from "../modules/civic/store.ts";

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clerkUserId: text("clerk_user_id").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    graphJson: jsonb("graph_json").$type<Roadmap>().notNull(),
    revision: integer("revision").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("plans_owner_updated_idx").on(table.clerkUserId, table.updatedAt, table.id),
    check("plans_positive_revision", sql`${table.revision} > 0`),
  ],
);

export const messageRoleEnum = pgEnum("message_role", ["user", "assistant"]);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    role: messageRoleEnum("role").notNull(),
    content: text("content").notNull(),
    sourceCitations: jsonb("source_citations").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("messages_plan_created_idx").on(table.planId, table.createdAt, table.id)],
);

export const content = pgTable(
  "content",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    tags: text("tags").array().notNull().default([]),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("content_url_idx").on(table.url)],
);

export type Plan = typeof plans.$inferSelect;
export type NewPlan = typeof plans.$inferInsert;

export const civicPlanRuntime = pgTable(
  "civic_plan_runtime",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => plans.id),
    ownerId: text("owner_id").notNull(),
    createKey: uuid("create_key").notNull(),
    version: integer("version").notNull().default(0),
    deleted: boolean("deleted").notNull().default(false),
    payload: jsonb("payload").$type<RecordState>().notNull(),
  },
  (table) => [
    index("civic_runtime_owner").on(table.ownerId, table.deleted),
    unique("civic_plan_runtime_owner_id_create_key_key").on(table.ownerId, table.createKey),
  ],
);
export const civicSourceRegistry = pgTable("civic_source_registry", {
  slug: text("slug").primaryKey(),
  url: text("url").notNull(),
  authority: text("authority").notNull(),
  description: text("description").notNull(),
});
export const civicSourceCache = pgTable("civic_source_cache", {
  cacheKey: text("cache_key").primaryKey(),
  payload: jsonb("payload").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
