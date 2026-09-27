import type { IntakeAnswer, IntakeQuestion, Plan, PlanIntake, Question, ResearchBrief } from "./contracts.ts";
import { CivicError, parse } from "./domain.ts";

export function validateIntakeQuestions(input: unknown): IntakeQuestion[] {
  const { questions } = parse<{ questions: IntakeQuestion[] }>("IntakeQuestions", input);
  return questions.map((q, index) => {
    if (
      (q.type === "choice" && !q.options.length) ||
      new Set(q.options.map((o) => o.value)).size !== q.options.length
    )
      throw new CivicError(400, "VALIDATION_ERROR", "Invalid intake choices");
    // IDs are assigned by the server, never accepted as object keys from model text.
    return { ...q, id: `intake_${index + 1}` };
  });
}

export function fallbackIntakeQuestions(plan: Plan): IntakeQuestion[] {
  const questions: IntakeQuestion[] = [];
  if (!plan.jurisdictionId)
    questions.push({
      id: "intake_location",
      topic: "location",
      text: "Which city and state is this for?",
      type: "text",
      options: [],
      reason: "Procedures can vary by location.",
    });
  questions.push({
    id: "intake_stage",
    topic: "stage",
    text: "What stage are you at with this task?",
    type: "text",
    options: [],
    reason: "This helps research focus on your next steps.",
  });
  return questions;
}

export function answerMatches(question: Pick<IntakeQuestion, "type" | "options">, value: unknown): boolean {
  if (question.type === "boolean") return typeof value === "boolean";
  if (question.type === "number") return typeof value === "number" && Number.isFinite(value);
  if (typeof value !== "string" || !value.trim() || value.length > 1000) return false;
  return question.type !== "choice" || question.options.some((o) => o.value === value);
}

export function validateIntakeAnswer(question: IntakeQuestion, answer: IntakeAnswer) {
  parse<IntakeAnswer>("IntakeAnswer", answer);
  if (answer.status === "answered" && !answerMatches(question, answer.value))
    throw new CivicError(400, "VALIDATION_ERROR", "Answer does not match the question type or choices");
}

export function intakeComplete(intake: PlanIntake) {
  return intake.questions.every((q) => Object.hasOwn(intake.answers, q.id));
}

export function buildResearchBrief(originalQuery: string, intake: PlanIntake): ResearchBrief {
  const confirmedContext: ResearchBrief["confirmedContext"] = [];
  const unknowns: ResearchBrief["unknowns"] = [];
  const lines: string[] = [];
  const searchParts: string[] = [];
  // Bounded segments keep location/stage from being lost after a long original query.
  for (const topic of ["task", "location", "stage", "role", "context"] as const) {
    for (const q of intake.questions.filter((q) => q.topic === topic)) {
      const answer = intake.answers[q.id];
      if (!answer || answer.status === "unknown") {
        unknowns.push({ questionId: q.id, question: q.text });
        continue;
      }
      validateIntakeAnswer(q, answer);
      confirmedContext.push({ questionId: q.id, question: q.text, value: answer.value });
      const label = q.options.find((o) => o.value === answer.value)?.label ?? String(answer.value);
      lines.push(`${q.text}: ${label}`);
      searchParts.push(`${topic}: ${label}`.replace(/\s+/g, " ").slice(0, 50));
    }
  }
  const renderedText = [
    `Original request: ${originalQuery}`,
    ...lines,
    ...unknowns.map((q) => `Unknown: ${q.question}`),
    ...(intake.additionalContext.trim()
      ? [`Additional user context: ${intake.additionalContext.trim()}`]
      : []),
    "Research objective: Find source-supported steps, dependencies, requirements, offices, and published fees/timelines for this context. Cite extracted evidence. Keep missing facts unknown; do not invent requirements.",
  ].join("\n");
  if (renderedText.length > 8000)
    throw new CivicError(
      400,
      "BRIEF_TOO_LONG",
      "The research summary is too long. Shorten your answers or additional context.",
    );
  return parse<ResearchBrief>("ResearchBrief", {
    version: 1,
    originalQuery,
    confirmedContext,
    unknowns,
    additionalContext: intake.additionalContext,
    searchQuery:
      [
        originalQuery.replace(/\s+/g, " ").slice(0, 140),
        ...searchParts,
        intake.additionalContext.replace(/\s+/g, " ").slice(0, 90),
      ]
        .join(" ")
        .trim()
        .slice(0, 500) || "civic procedure",
    renderedText,
  });
}

/** Do not map an intake answer to a new question merely because IDs coincide. */
export function compatibleIntakeQuestion(before: IntakeQuestion, after: Question) {
  return (
    before.id === after.id &&
    before.text === after.text &&
    before.type === after.type &&
    JSON.stringify(before.options) === JSON.stringify(after.options)
  );
}
