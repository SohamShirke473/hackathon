import fixture from "./fixtures/roadmap.synthetic.json" with { type: "json" };
import { ApiError } from "../../common/errors/ApiError.ts";
import { definitionSchema, type Definition } from "./knowledge.types.ts";
import { parseDefinition } from "./knowledge.validation.ts";

// Add team-reviewed, immutable procedure definitions here. Never register LLM output directly.
const reviewedDefinitions: Definition[] = [];
const demoDefinition = parseDefinition(definitionSchema.strip().parse(fixture.roadmapPreview));

export function getProcedureDefinition(versionId: string): Definition {
  const reviewed = reviewedDefinitions.find((definition) => definition.procedure.versionId === versionId);
  if (reviewed) return parseDefinition(reviewed);
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_DEMO_ROADMAPS === "true" &&
    demoDefinition.procedure.versionId === versionId
  )
    return structuredClone(demoDefinition);
  throw ApiError.notFound("No supported procedure version found");
}
