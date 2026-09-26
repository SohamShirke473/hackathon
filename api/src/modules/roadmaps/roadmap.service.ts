import { ApiError } from "../../common/errors/ApiError.ts";
import { paginate } from "../../common/utils/pagination.ts";
import { evaluateRoadmap } from "../knowledge/knowledge.evaluator.ts";
import { getProcedureDefinition } from "../knowledge/knowledge.registry.ts";
import { definitionSchema, type Definition } from "../knowledge/knowledge.types.ts";
import { createRoadmapRepository, type RoadmapRepository } from "./roadmap.repository.ts";
import type { Plan } from "./roadmap.schema.ts";
import type { CreateRoadmapBody, ProgressBody, RoadmapListQuery } from "./roadmap.validation.ts";

function present(plan: Plan) {
  return {
    contractVersion: plan.graphJson.contractVersion,
    id: plan.id,
    title: plan.title,
    revision: plan.revision,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    roadmap: plan.graphJson,
  };
}

export function createRoadmapService(
  repository: RoadmapRepository = createRoadmapRepository(),
  findDefinition: (versionId: string) => Definition = getProcedureDefinition,
) {
  const requirePlan = async (owner: string, id: string) => {
    const plan = await repository.get(owner, id);
    if (!plan) throw ApiError.notFound("Roadmap not found");
    return plan;
  };
  const revisionConflict = () =>
    ApiError.conflict("Roadmap changed; reload and retry", { code: "REVISION_CONFLICT" });
  return {
    async create(owner: string, input: CreateRoadmapBody) {
      const definition = findDefinition(input.procedureVersionId);
      const graphJson = evaluateRoadmap(definition, {
        answers: input.answers,
        declaredRequirementIds: input.declaredRequirementIds,
        completedStepIds: [],
      });
      const plan = await repository.create({
        clerkUserId: owner,
        title: input.title ?? definition.procedure.title,
        graphJson,
      });
      return { ...present(plan), messages: [], messagesTruncated: false };
    },
    async list(owner: string, query: RoadmapListQuery) {
      const { items, total } = await repository.list(owner, query.page, query.limit);
      return paginate(items, total, query.page, query.limit);
    },
    async get(owner: string, id: string) {
      const plan = await requirePlan(owner, id);
      return { ...present(plan), ...(await repository.getMessages(owner, id)) };
    },
    async updateProgress(owner: string, id: string, input: ProgressBody) {
      const plan = await requirePlan(owner, id);
      if (plan.revision !== input.expectedRevision) throw revisionConflict();
      // Use the saved immutable definition, not whatever the current registry publishes.
      const definition = definitionSchema.strip().parse(plan.graphJson);
      const current = evaluateRoadmap(definition, plan.graphJson.state);
      const state = structuredClone(current.state);
      const operation = input.operation;
      switch (operation.type) {
        case "set_step_completed": {
          const step = current.evaluation.steps.find((item) => item.stepId === operation.stepId);
          const node = current.nodes.find((item) => item.id === operation.stepId);
          if (!step || step.applicability !== "applicable" || node?.kind !== "step" || !node.actionable) {
            throw ApiError.badRequest("Step must be an applicable actionable step");
          }
          const completed = new Set(state.completedStepIds);
          if (operation.completed) completed.add(operation.stepId);
          else completed.delete(operation.stepId);
          state.completedStepIds = [...completed];
          break;
        }
        case "set_requirement_available": {
          if (
            !definition.nodes.some(
              (node) => node.kind === "requirement" && node.id === operation.requirementId,
            )
          ) {
            throw ApiError.badRequest("Unknown requirement");
          }
          const requirements = new Set(state.declaredRequirementIds);
          if (operation.available) requirements.add(operation.requirementId);
          else requirements.delete(operation.requirementId);
          state.declaredRequirementIds = [...requirements];
          break;
        }
        case "set_answer":
          state.answers = { ...state.answers, [operation.questionId]: operation.value };
          break;
      }
      const graph = evaluateRoadmap(definition, state);
      const updated = await repository.updateProgress(owner, id, input.expectedRevision, graph);
      if (!updated) {
        await requirePlan(owner, id);
        throw revisionConflict();
      }
      return present(updated);
    },
    async delete(owner: string, id: string, expectedRevision: number) {
      const plan = await requirePlan(owner, id);
      if (plan.revision !== expectedRevision) throw revisionConflict();
      if (!(await repository.delete(owner, id, expectedRevision))) {
        await requirePlan(owner, id);
        throw revisionConflict();
      }
    },
  };
}

export type RoadmapService = ReturnType<typeof createRoadmapService>;
