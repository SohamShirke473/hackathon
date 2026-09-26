import { createHash, randomUUID } from "node:crypto";
import { Ajv2020 } from "ajv/dist/2020.js";
import { default as formats } from "ajv-formats";
import schemas from "./schemas.json" with { type: "json" };
import type { Graph, PersonalState, Why } from "./contracts.ts";

export class CivicError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
const ajv = new Ajv2020({ strict: false, allErrors: true });
// CJS interop differs between NodeNext and the bundled TypeScript versions.
const addFormats = formats as unknown as (instance: Ajv2020) => void;
addFormats(ajv);
ajv.addSchema(schemas);
export function parse<T>(name: string, value: unknown): T {
  const validate = ajv.getSchema(`${schemas.$id}#/$defs/${name}`);
  if (!validate) throw new Error(`Unknown contract: ${name}`);
  if (!validate(value))
    throw new CivicError(400, "VALIDATION_ERROR", "Validation failed", {
      fields: validate.errors?.map((e) => ({ path: e.instancePath, message: e.message })),
    });
  return value as T;
}
export const now = () => new Date().toISOString();
export const id = () => randomUUID();
export function fingerprint(value: unknown): string {
  const stable = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, x]) => [k, stable(x)]),
          )
        : v;
  return createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex");
}
export const unknownWhy = (): Why => ({
  status: "unknown",
  text: null,
  conditionIds: [],
  requirementGroupIds: [],
  evidenceIds: [],
  reviewedAt: null,
});
export const emptyState = (): PersonalState => ({
  answers: {},
  declaredRequirementIds: [],
  completedStepIds: [],
  applicantRole: null,
});
export function emptyGraph(title: string): Graph {
  return {
    schemaVersion: 2,
    contractVersion: "0.2-draft",
    dataMode: "unavailable",
    title,
    procedure: null,
    state: emptyState(),
    questions: [],
    conditions: [],
    nodes: [],
    requirementGroups: [],
    edges: [],
    parallelGroups: [],
    evidence: [],
    evaluation: {
      steps: [],
      nextActionIds: [],
      unresolvedQuestionIds: [],
      progress: { completed: 0, total: 0, percent: null, provisional: true },
      warnings: [],
    },
  };
}
export function conflict(code = "REVISION_CONFLICT", details?: unknown): never {
  throw new CivicError(
    409,
    code,
    "The plan changed or another run is active. Reload before saving.",
    details,
  );
}
export { schemas };
