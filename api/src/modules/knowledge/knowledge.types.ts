import { z } from "zod";

const id = z.string().min(1).max(200);
const evidenceIds = z.array(id);
const baseNode = {
  id,
  title: z.string(),
  description: z.string(),
  evidenceIds,
  reviewStatus: z.enum(["reviewed", "unreviewed", "rejected"]),
};
const nodeSchema = z.discriminatedUnion("kind", [
  z
    .object({ ...baseNode, kind: z.literal("step"), conditionId: id.nullable(), actionable: z.boolean() })
    .passthrough(),
  z
    .object({
      ...baseNode,
      kind: z.literal("requirement"),
      requirementKind: z.enum(["document", "prerequisite"]),
    })
    .passthrough(),
]);
export const answerSchema = z.union([z.boolean(), z.string().max(2000), z.number().finite(), z.null()]);
export const stateSchema = z
  .object({
    answers: z.record(id, answerSchema).default({}),
    declaredRequirementIds: z.array(id).max(200).default([]),
    completedStepIds: z.array(id).max(200).default([]),
  })
  .strict();

export const definitionSchema = z
  .object({
    contractVersion: z.literal("0.1-draft"),
    dataMode: z.enum(["reviewed", "synthetic"]),
    procedure: z
      .object({
        id,
        versionId: id,
        jurisdictionId: id,
        title: z.string(),
        status: z.enum(["published", "fixture"]),
      })
      .strict(),
    questions: z.array(
      z
        .object({
          id,
          text: z.string(),
          type: z.enum(["boolean", "choice", "text", "number"]),
          options: z.array(z.object({ value: z.string(), label: z.string() })),
          evidenceIds,
        })
        .strict(),
    ),
    conditions: z.array(
      z
        .object({
          id,
          answerKey: id,
          operator: z.literal("equals"),
          value: z.union([z.boolean(), z.string(), z.number().finite()]),
          evidenceIds,
        })
        .strict(),
    ),
    nodes: z.array(nodeSchema).min(1).max(200),
    requirementGroups: z.array(
      z
        .object({
          id,
          targetStepId: id,
          mode: z.enum(["all", "any"]),
          memberNodeIds: z.array(id).min(1),
          conditionId: id.nullable(),
          evidenceIds,
        })
        .strict(),
    ),
    edges: z.array(
      z.object({ id, sourceNodeId: id, targetStepId: id, requirementGroupId: id, evidenceIds }).strict(),
    ),
    parallelGroups: z.array(z.object({ id, stepIds: z.array(id).min(2), evidenceIds }).strict()),
    evidence: z.array(
      z
        .object({
          id,
          claimId: id,
          claimText: z.string(),
          sourceUrl: z.string().url(),
          sourceType: z.enum(["official", "third_party", "community", "synthetic"]),
          excerpt: z.string().min(1),
          reviewStatus: z.enum(["reviewed", "unreviewed", "rejected"]),
        })
        .passthrough(),
    ),
  })
  .strict();

export type Definition = z.infer<typeof definitionSchema>;
export type RoadmapState = z.infer<typeof stateSchema>;
export type StepEvaluation = {
  stepId: string;
  applicability: "applicable" | "not_applicable" | "unknown";
  readiness: "ready" | "blocked" | "needs_information" | null;
  completed: boolean;
  unmetGroups: { groupId: string; mode: "all" | "any"; missingNodeIds: string[]; evidenceIds: string[] }[];
  unresolvedConditionIds: string[];
};
export type Roadmap = Definition & {
  state: RoadmapState;
  evaluation: {
    steps: StepEvaluation[];
    nextActionIds: string[];
    unresolvedQuestionIds: string[];
    progress: { completed: number; total: number; percent: number | null; provisional: boolean };
    warnings: { code: string; message: string; nodeIds: string[]; evidenceIds: string[] }[];
  };
};
