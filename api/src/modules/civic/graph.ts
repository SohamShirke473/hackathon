import type {
  Graph,
  EvaluatedStep,
  Navigator,
  RequirementGroup,
  Recovery,
  RecoveryInput,
  Source,
  Why,
  StepNode,
} from "./contracts.ts";
import { CivicError, fingerprint, parse, unknownWhy } from "./domain.ts";
import { completionChecks } from "./completion.ts";

export type ExtractedSource = Source & { markdown: string; versionId: string };
const textKey = (s: string) => s.replace(/\s+/g, " ").trim();
export function validateGraph(input: unknown, sources?: ExtractedSource[]): Graph {
  const g = parse<Graph>("Graph", input);
  const unique = (xs: { id: string }[], label: string) => {
    if (new Set(xs.map((x) => x.id)).size !== xs.length)
      throw new CivicError(400, "INVALID_GRAPH", `Duplicate ${label} IDs`);
  };
  for (const [label, xs] of Object.entries({
    nodes: g.nodes,
    groups: g.requirementGroups,
    edges: g.edges,
    conditions: g.conditions,
    questions: g.questions,
    evidence: g.evidence,
    parallel: g.parallelGroups,
  }))
    unique(xs, label);
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const groups = new Map(g.requirementGroups.map((x) => [x.id, x]));
  const conditions = new Set(g.conditions.map((c) => c.id));
  const evidence = new Set(g.evidence.map((e) => e.id));
  const fail = (message: string): never => {
    throw new CivicError(400, "INVALID_GRAPH", message);
  };
  function references(x: unknown) {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) {
      x.forEach(references);
      return;
    }
    for (const [key, value] of Object.entries(x)) {
      if (key === "evidenceIds" && Array.isArray(value) && value.some((id) => !evidence.has(String(id))))
        fail("Unknown evidence reference");
      references(value);
    }
  }
  references(g);
  for (const c of g.conditions)
    if (
      !g.questions.some((q) => q.id === c.answerKey) &&
      !["applicantRole", "jurisdictionId"].includes(c.answerKey)
    )
      fail("Condition refers to unknown question");
  for (const n of g.nodes)
    if (n.kind === "step" && n.conditionId && !conditions.has(n.conditionId)) fail("Unknown step condition");
  for (const n of g.nodes)
    if (n.kind === "step")
      for (const timing of n.timingWindows ?? []) {
        if (timing.stepId !== n.id || !timing.evidenceIds.length)
          fail("Timing must cite evidence for its own step");
      }
  const feeIdentities = new Map<string, string>();
  for (const n of g.nodes)
    if (n.kind === "step" && n.fee.id) {
      const signature = fingerprint({
        amount: n.fee.amount,
        currency: n.fee.currency,
        status: n.fee.status,
        amountKind: n.fee.amountKind ?? "fixed",
      });
      const previous = feeIdentities.get(n.fee.id);
      if (previous && previous !== signature) fail("Conflicting amounts for the same fee identity");
      feeIdentities.set(n.fee.id, signature);
    }
  for (const group of g.requirementGroups) {
    if (nodes.get(group.targetStepId)?.kind !== "step" || group.memberNodeIds.some((id) => !nodes.has(id)))
      fail("Unknown group member/target");
    if (group.conditionId && !conditions.has(group.conditionId)) fail("Unknown group condition");
    if (new Set(group.memberNodeIds).size !== group.memberNodeIds.length) fail("Duplicate group member");
    for (const member of group.memberNodeIds)
      if (
        !g.edges.some(
          (e) =>
            e.sourceNodeId === member &&
            e.targetStepId === group.targetStepId &&
            e.requirementGroupId === group.id,
        )
      )
        fail("Missing group edge");
  }
  for (const e of g.edges) {
    const group = groups.get(e.requirementGroupId);
    if (!group || group.targetStepId !== e.targetStepId || !group.memberNodeIds.includes(e.sourceNodeId))
      fail("Edge/group mismatch");
  }
  const visiting = new Set<string>(),
    done = new Set<string>();
  function visit(id: string) {
    if (visiting.has(id)) fail("Cyclic dependency");
    if (done.has(id)) return;
    visiting.add(id);
    for (const e of g.edges.filter((e) => e.targetStepId === id)) visit(e.sourceNodeId);
    visiting.delete(id);
    done.add(id);
  }
  g.nodes.forEach((n) => visit(n.id));
  const reaches = (from: string, to: string): boolean =>
    g.edges.some((e) => e.sourceNodeId === from && (e.targetStepId === to || reaches(e.targetStepId, to)));
  for (const p of g.parallelGroups) {
    if (p.stepIds.some((id) => nodes.get(id)?.kind !== "step")) fail("Unknown parallel step");
    for (const a of p.stepIds)
      for (const b of p.stepIds) if (a !== b && reaches(a, b)) fail("Dependent steps cannot be parallel");
  }
  if (sources)
    for (const e of g.evidence) {
      const source = sources.find(
        (s) => s.id === e.sourceId && s.versionId === e.sourceVersionId && s.extractionStatus !== "failed",
      );
      if (!source) throw new CivicError(400, "INVALID_GRAPH", "Unknown extracted source");
      if (!e.excerpt.trim() || !textKey(source.markdown).includes(textKey(e.excerpt)))
        fail("Evidence excerpt is not in an extracted source");
      if (e.sourceUrl !== source.finalUrl && e.sourceUrl !== source.url)
        fail("Evidence URL does not match its source");
      if (
        e.sourceType !==
        (
          {
            official: "official",
            secondary: "third_party",
            community: "community",
            unclassified: "third_party",
          } as const
        )[source.authority]
      )
        fail("Source authority mismatch");
      if (e.jurisdictionId !== g.procedure?.jurisdictionId) fail("Evidence jurisdiction mismatch");
      e.fetchedAt = source.retrievedAt!;
      e.sourceTitle = source.title;
      e.reviewedAt = null;
      e.reviewStatus = "unreviewed";
    }
  return g;
}

export function evaluate(g: Graph): Graph {
  const result = structuredClone(g);
  const state = result.state;
  const completion = completionChecks(result);
  const nodes = new Map(result.nodes.map((n) => [n.id, n]));
  const calculated = new Map<string, EvaluatedStep>();
  const supported = (ids: string[]) =>
    ids.length > 0 &&
    ids.every((id) =>
      result.evidence.some(
        (e) =>
          e.id === id &&
          e.reviewStatus !== "rejected" &&
          (result.dataMode === "synthetic" || e.sourceType === "official"),
      ),
    );
  const condition = (id: string | null): boolean | null => {
    if (!id) return true;
    const c = result.conditions.find((c) => c.id === id);
    if (!c || !supported(c.evidenceIds)) return null;
    const value =
      c.answerKey === "applicantRole"
        ? state.applicantRole
        : c.answerKey === "jurisdictionId"
          ? result.procedure?.jurisdictionId
          : state.answers[c.answerKey];
    return value == null ? null : value === c.value;
  };
  const materialGap = (id: string) =>
    result.evaluation.warnings.some(
      (w) =>
        ["MISSING_EVIDENCE", "CONFLICTING_EVIDENCE", "STALE_EVIDENCE", "INCOMPLETE_SOURCE"].includes(
          w.code,
        ) &&
        (!w.nodeIds.length || w.nodeIds.includes(id)),
    );
  function step(id: string): EvaluatedStep {
    const cached = calculated.get(id);
    if (cached) return cached;
    const n = nodes.get(id);
    if (!n || n.kind !== "step") throw new Error("Invalid step reference");
    const active = condition(n.conditionId);
    const completed = completion.get(id)?.completed ?? false;
    const entry: EvaluatedStep = {
      stepId: id,
      applicability: active === null ? "unknown" : active ? "applicable" : "not_applicable",
      readiness: active === false ? null : "ready",
      completed,
      unmetGroups: [],
      unresolvedConditionIds: [],
      trafficLight: null,
      statusLabel: "Not applicable",
      statusReason: unknownWhy(),
      preparationActionIds: [],
    };
    calculated.set(id, entry);
    if (active === false) return entry;
    let unknown = active === null || !n.actionable || !supported(n.evidenceIds) || materialGap(id);
    if (active === null && n.conditionId) entry.unresolvedConditionIds.push(n.conditionId);
    for (const group of result.requirementGroups.filter((x) => x.targetStepId === id)) {
      if (group.classification && group.classification !== "required") continue;
      const applicable = condition(group.conditionId);
      if (applicable === false) continue;
      if (applicable === null) {
        unknown = true;
        if (group.conditionId) entry.unresolvedConditionIds.push(group.conditionId);
        continue;
      }
      if (!supported(group.evidenceIds)) unknown = true;
      let uncertainMember = false;
      const satisfied = group.memberNodeIds.filter((member) => {
        const prerequisite = nodes.get(member)!;
        if (prerequisite.kind === "requirement") {
          if (!supported(prerequisite.evidenceIds)) uncertainMember = true;
          return supported(prerequisite.evidenceIds) && state.declaredRequirementIds.includes(member);
        }
        const prerequisiteState = step(member);
        if (
          prerequisiteState.readiness === "needs_information" ||
          prerequisiteState.applicability === "unknown"
        )
          uncertainMember = true;
        return (
          prerequisiteState.completed &&
          prerequisiteState.readiness === "ready" &&
          prerequisiteState.applicability === "applicable"
        );
      });
      if (group.mode === "all" ? satisfied.length !== group.memberNodeIds.length : satisfied.length === 0) {
        if (uncertainMember) unknown = true;
        const missing = group.memberNodeIds.filter((x) => !satisfied.includes(x));
        entry.unmetGroups.push({
          groupId: group.id,
          mode: group.mode,
          missingNodeIds: missing,
          evidenceIds: group.evidenceIds,
        });
        for (const member of missing)
          if (
            nodes.get(member)?.kind === "step" &&
            step(member).readiness === "ready" &&
            !step(member).completed
          )
            entry.preparationActionIds.push(member);
      }
    }
    entry.unresolvedConditionIds = [...new Set(entry.unresolvedConditionIds)];
    entry.preparationActionIds = [...new Set(entry.preparationActionIds)];
    entry.readiness = unknown ? "needs_information" : entry.unmetGroups.length ? "blocked" : "ready";
    entry.trafficLight = unknown
      ? "UNKNOWN"
      : entry.readiness === "ready"
        ? "READY"
        : entry.preparationActionIds.length
          ? "PREPARE"
          : "BLOCKED";
    entry.statusLabel = {
      UNKNOWN: "More information needed",
      READY: "Ready according to researched sources",
      PREPARE: "Preparation available",
      BLOCKED: "Prerequisites missing",
    }[entry.trafficLight];
    entry.statusReason = {
      status: unknown ? "unknown" : "known",
      text: entry.statusLabel,
      conditionIds: entry.unresolvedConditionIds,
      requirementGroupIds: entry.unmetGroups.map((x) => x.groupId),
      evidenceIds: n.evidenceIds,
      reviewedAt: null,
    };
    return entry;
  }
  result.evaluation.steps = result.nodes.filter((n) => n.kind === "step").map((n) => step(n.id));
  const applicable = result.evaluation.steps.filter((s) => s.applicability === "applicable");
  // Only declarations whose prerequisite chain is satisfied count as done.
  const completed = applicable.filter((s) => s.completed).length;
  result.evaluation.nextActionIds = applicable
    .filter(
      (s) =>
        !s.completed &&
        s.readiness === "ready" &&
        nodes.get(s.stepId)?.kind === "step" &&
        (nodes.get(s.stepId) as { actionable: boolean }).actionable,
    )
    .map((s) => s.stepId);
  result.evaluation.unresolvedQuestionIds = [
    ...new Set(
      result.evaluation.steps
        .flatMap((s) => s.unresolvedConditionIds)
        .map((id) => result.conditions.find((c) => c.id === id)?.answerKey)
        .filter((x): x is string => !!x),
    ),
  ];
  result.evaluation.progress = {
    completed,
    total: applicable.length,
    percent: applicable.length ? Math.round((completed / applicable.length) * 100) : null,
    provisional:
      result.dataMode === "research" ||
      result.evaluation.steps.some(
        (s) => s.applicability === "unknown" || s.readiness === "needs_information",
      ),
  };
  result.evaluation.warnings = result.evaluation.warnings.filter((w) => w.code !== "COMPLETION_INCONSISTENT");
  for (const s of result.evaluation.steps)
    if (state.completedStepIds.includes(s.stepId) && !s.completed)
      result.evaluation.warnings.push({
        code: "COMPLETION_INCONSISTENT",
        message: "A recorded completion is waiting for its required prerequisites or applicability answers. It is not counted as done.",
        nodeIds: [s.stepId],
        evidenceIds: [],
      });
  return result;
}

export function navigator(planId: string, revision: number, g: Graph, selected?: string): Navigator {
  const stepId = selected ?? g.evaluation.nextActionIds[0] ?? null;
  const node = g.nodes.find((n): n is StepNode => n.id === stepId && n.kind === "step");
  if (selected && !node) throw new CivicError(400, "VALIDATION_ERROR", "Unknown stepId");
  const current = g.evaluation.steps.find((s) => s.stepId === stepId);
  const activeGroup = (group: RequirementGroup): "active" | "inactive" | "unknown" => {
    if (!group.conditionId) return "active";
    const c = g.conditions.find((c) => c.id === group.conditionId)!;
    const value =
      c.answerKey === "applicantRole"
        ? g.state.applicantRole
        : c.answerKey === "jurisdictionId"
          ? g.procedure?.jurisdictionId
          : g.state.answers[c.answerKey];
    return value == null ? "unknown" : value === c.value ? "active" : "inactive";
  };
  const fees = new Map<string, Navigator["costs"]["items"][number]>();
  for (const n of g.nodes)
    if (n.kind === "step") {
      const fee = n.fee;
      // Equal amounts/excerpts are not proof that two steps charge the same fee.
      const key = fee.id ?? `step:${n.id}`;
      const applicability = g.evaluation.steps.find((s) => s.stepId === n.id)?.applicability ?? "unknown";
      const existing = fees.get(key);
      if (existing) {
        existing.stepIds.push(n.id);
        if (applicability === "applicable" || existing.applicability === "applicable")
          existing.applicability = "applicable";
        else if (applicability === "unknown") existing.applicability = "unknown";
        continue;
      }
      let amountMinor: number | null = null;
      if (
        fee.status === "published" &&
        fee.amount !== null &&
        fee.currency &&
        fee.evidenceIds.length &&
        (!fee.amountKind || fee.amountKind === "fixed")
      ) {
        try {
          const digits =
            new Intl.NumberFormat("en", { style: "currency", currency: fee.currency }).resolvedOptions()
              .maximumFractionDigits ?? 2;
          const value = fee.amount * 10 ** digits;
          if (Number.isSafeInteger(Math.round(value))) amountMinor = Math.round(value);
        } catch {
          /* Unknown currency stays unknown. */
        }
      }
      const step = g.evaluation.steps.find((s) => s.stepId === n.id);
      fees.set(key, {
        id: `fee_${fingerprint(key).slice(0, 20)}`,
        stepIds: [n.id],
        label: `${n.title}: fee`,
        amountMinor,
        currency: fee.currency,
        amountKind: fee.amountKind === "variable" ? "variable" : amountMinor === null ? "unknown" : "fixed",
        applicability: step?.applicability ?? "unknown",
        evidenceIds: fee.evidenceIds,
        note: fee.note,
      });
    }
  const items = [...fees.values()];
  const totals = new Map<string, { currency: string; amountMinor: number; includedFeeIds: string[] }>();
  const excluded: string[] = [];
  for (const fee of items) {
    if (fee.amountMinor === null || !fee.currency || fee.applicability !== "applicable") {
      excluded.push(fee.id);
      continue;
    }
    const sum = totals.get(fee.currency) ?? { currency: fee.currency, amountMinor: 0, includedFeeIds: [] };
    sum.amountMinor += fee.amountMinor;
    sum.includedFeeIds.push(fee.id);
    totals.set(fee.currency, sum);
  }
  const ready = new Set(g.evaluation.nextActionIds);
  const parallels = g.parallelGroups.filter(
    (p) => p.evidenceIds.length && p.stepIds.every((id) => ready.has(id)),
  );
  const windows = g.nodes.flatMap((n) => (n.kind === "step" ? (n.timingWindows ?? []) : []));
  return {
    planId,
    revision,
    procedureVersionId: g.procedure?.versionId ?? null,
    status: g.procedure ? "ready" : "needs_clarification",
    goal: g.title,
    selectedStepId: stepId,
    questions: g.questions.filter((q) => g.evaluation.unresolvedQuestionIds.includes(q.id)),
    stepStates: g.evaluation.steps,
    nextActionIds: g.evaluation.nextActionIds,
    preparationActionIds: [...new Set(g.evaluation.steps.flatMap((s) => s.preparationActionIds))],
    parallelOpportunities: parallels,
    blockers: current?.unmetGroups ?? [],
    preparation: node
      ? {
          status: "known",
          groups: g.requirementGroups
            .filter((x) => x.targetStepId === stepId)
            .map((group) => ({
              id: group.id,
              mode: group.mode,
              classification: group.classification ?? "required",
              applicability: activeGroup(group),
              evidenceIds: group.evidenceIds,
              items: group.memberNodeIds.map((id) => {
                const n = g.nodes.find((n) => n.id === id)!;
                return {
                  nodeId: id,
                  title: n.title,
                  availability:
                    g.state.declaredRequirementIds.includes(id) || g.state.completedStepIds.includes(id)
                      ? "declared_available"
                      : "not_declared",
                  evidenceIds: n.evidenceIds,
                  reviewStatus: n.reviewStatus,
                };
              }),
            })),
          warnings: g.evaluation.warnings,
        }
      : null,
    officeVisit: node
      ? {
          status: node.office ? "known" : "unknown",
          officeName: node.office?.name ?? null,
          address: node.office?.address ?? null,
          departmentName: node.department?.name ?? null,
          counter: node.visitDetails?.counter ?? null,
          purpose: node.visitDetails?.purpose ?? node.description,
          askFor: node.visitDetails?.askFor ?? null,
          currentAction: node.visitDetails?.currentAction ?? node.title,
          nextStepIds: g.edges.filter((e) => e.sourceNodeId === node.id).map((e) => e.targetStepId),
          evidenceIds: node.evidenceIds,
          missingFields: [
            ...(!node.office ? ["officeName"] : []),
            ...(!node.office?.address ? ["address"] : []),
            ...(!node.visitDetails?.counter ? ["counter"] : []),
            ...(!node.visitDetails?.askFor ? ["askFor"] : []),
          ],
        }
      : null,
    costs: {
      status: totals.size ? "known" : "unknown",
      items,
      knownSubtotals: [...totals.values()],
      excludedFeeIds: excluded,
      complete: items.length > 0 && !excluded.length,
      warnings: g.evaluation.warnings,
    },
    timing: {
      status: windows.length ? "known" : "unknown",
      publishedWindows: windows,
      sequentialDependencyCount: g.procedure
        ? g.edges.filter((e) => g.nodes.find((n) => n.id === e.sourceNodeId)?.kind === "step").length
        : null,
      independentPreparationTaskCount: parallels.length
        ? [...new Set(parallels.flatMap((p) => p.stepIds))].length
        : null,
      officeInteractionCount: null,
      provisional: true,
      warnings: g.evaluation.warnings,
    },
    applicant: {
      role: g.state.applicantRole,
      status: g.conditions.some((c) => c.answerKey === "applicantRole" && c.evidenceIds.length)
        ? "supported"
        : "unknown",
      message: "Only source-supported applicant conditions affect the roadmap.",
      evidenceIds: g.conditions.filter((c) => c.answerKey === "applicantRole").flatMap((c) => c.evidenceIds),
    },
    evidence: g.evidence,
    warnings: g.evaluation.warnings,
  };
}

export function recover(planId: string, revision: number, g: Graph, input: RecoveryInput): Recovery {
  const nav = navigator(planId, revision, g, input.stepId ?? undefined);
  const selected = g.nodes.find((n) => n.id === nav.selectedStepId);
  return {
    planId,
    revision,
    stepId: nav.selectedStepId,
    issue: input.issue,
    status: selected ? "known" : "unknown",
    known: selected ? [selected.description] : [],
    unknown: [
      "This view does not infer alternative requirements or analyze rejections.",
      ...(input.issue === "website_problem"
        ? ["Website availability has not been independently checked."]
        : []),
    ],
    evidenceIds: selected?.evidenceIds ?? [],
    blockers: nav.blockers,
    nextActionIds: nav.nextActionIds,
    actions: [
      {
        type:
          input.issue === "missing_document"
            ? "view_preparation"
            : input.issue === "unknown_destination"
              ? "view_office"
              : "return_to_roadmap",
        label:
          input.issue === "missing_document"
            ? "Review required items and alternatives"
            : "Return to procedure details",
        nodeId: nav.selectedStepId,
        evidenceId: null,
        url: null,
      },
      ...(selected?.evidenceIds ?? []).map((evidenceId) => ({
        type: "view_source" as const,
        label: "Read source wording",
        nodeId: nav.selectedStepId,
        evidenceId,
        url: g.evidence.find((e) => e.id === evidenceId)?.sourceUrl ?? null,
      })),
    ],
    siteAvailability: input.issue === "website_problem" ? "user_reported_problem" : "not_checked",
    siteCheckedAt: null,
  };
}
export function whyForQuestion(message: string): Why {
  return { ...unknownWhy(), text: message };
}
