import { z } from "zod";
import { paginationQuerySchema } from "../../common/utils/pagination.ts";
import { answerSchema, stateSchema } from "../knowledge/knowledge.types.ts";

const id = z.string().min(1).max(200);
export const roadmapIdParamsSchema = z.object({ id: z.string().uuid() }).strict();
export const roadmapListQuerySchema = paginationQuerySchema.strict();
export const createRoadmapBodySchema = z
  .object({
    procedureVersionId: id,
    title: z.string().trim().min(1).max(255).optional(),
    answers: stateSchema.shape.answers,
    declaredRequirementIds: stateSchema.shape.declaredRequirementIds,
  })
  .strict();
export const progressBodySchema = z
  .object({
    expectedRevision: z.number().int().positive().max(2147483646),
    operation: z.discriminatedUnion("type", [
      z.object({ type: z.literal("set_step_completed"), stepId: id, completed: z.boolean() }).strict(),
      z
        .object({ type: z.literal("set_requirement_available"), requirementId: id, available: z.boolean() })
        .strict(),
      z.object({ type: z.literal("set_answer"), questionId: id, value: answerSchema }).strict(),
    ]),
  })
  .strict();
export const deleteRoadmapBodySchema = z
  .object({ expectedRevision: z.number().int().positive().max(2147483647) })
  .strict();
export type CreateRoadmapBody = z.infer<typeof createRoadmapBodySchema>;
export type ProgressBody = z.infer<typeof progressBodySchema>;
export type RoadmapListQuery = z.infer<typeof roadmapListQuerySchema>;
