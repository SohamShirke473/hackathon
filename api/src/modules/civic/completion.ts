/** Shared, dependency-free personal-progress rules used by the API and UI.
 * Source confidence is intentionally separate from prerequisite completion.
 */
export interface CompletionGraph {
  nodes: { id: string; kind: string; conditionId?: string | null }[];
  requirementGroups: { id: string; targetStepId: string; mode: 'all' | 'any'; memberNodeIds: string[];
    conditionId: string | null; classification?: string }[];
  edges: { sourceNodeId: string; targetStepId: string; requirementGroupId: string }[];
  conditions: { id: string; answerKey: string; value: unknown }[];
  procedure: { jurisdictionId: string } | null;
  state: { answers: Record<string, unknown>; applicantRole: string | null; completedStepIds: string[]; declaredRequirementIds: string[] };
  evaluation: { warnings: { code: string }[] };
}

export interface CompletionCheck {
  canComplete: boolean;
  completed: boolean;
  blockedGroups: { id: string; mode: 'all' | 'any'; missingNodeIds: string[] }[];
  unresolvedConditionIds: string[];
}

export function completionChecks(graph: CompletionGraph): Map<string, CompletionCheck> {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const checks = new Map<string, CompletionCheck>();
  const visiting = new Set<string>();
  const sourceOnly = graph.evaluation.warnings.some(w => w.code === 'SOURCE_REVIEW_ONLY');
  const condition = (id?: string | null): boolean | null => {
    if (!id) return true;
    const rule = graph.conditions.find(c => c.id === id);
    if (!rule) return null;
    const value = rule.answerKey === 'applicantRole' ? graph.state.applicantRole
      : rule.answerKey === 'jurisdictionId' ? graph.procedure?.jurisdictionId : graph.state.answers[rule.answerKey];
    return value == null ? null : value === rule.value;
  };
  const blocked = (): CompletionCheck => ({ canComplete: false, completed: false, blockedGroups: [], unresolvedConditionIds: [] });
  const check = (id: string): CompletionCheck => {
    const cached = checks.get(id);
    if (cached) return cached;
    const node = nodes.get(id);
    // Fail closed for malformed legacy references/cycles; never recurse forever.
    if (!node || node.kind !== 'step' || visiting.has(id)) return blocked();
    visiting.add(id);
    const result = blocked();
    const applies = condition(node.conditionId);
    if (applies === null && node.conditionId) result.unresolvedConditionIds.push(node.conditionId);
    const groups = graph.requirementGroups.filter(g => g.targetStepId === id);
    // Valid graphs encode edges in groups. Preserve standalone legacy edges too.
    for (const edge of graph.edges.filter(e => e.targetStepId === id)) {
      if (!groups.some(g => g.id === edge.requirementGroupId && g.memberNodeIds.includes(edge.sourceNodeId))) {
        groups.push({ id: `edge:${edge.sourceNodeId}:${id}`, targetStepId: id, mode: 'all',
          memberNodeIds: [edge.sourceNodeId], conditionId: null });
      }
    }
    for (const group of groups) {
      // Product invariant: a displayed workflow arrow locks its dependent step,
      // even on saved drafts whose order is classified as recommended. Source
      // confidence must never bypass progress order. Optional document groups
      // remain optional; do not replace this with a blanket classification skip.
      const workflowOrder = graph.edges.some(edge => edge.requirementGroupId === group.id &&
        edge.targetStepId === id && nodes.get(edge.sourceNodeId)?.kind === 'step');
      if (group.classification && group.classification !== 'required' && !workflowOrder) continue;
      const active = condition(group.conditionId);
      if (active === false) continue;
      if (active === null) {
        if (group.conditionId) result.unresolvedConditionIds.push(group.conditionId);
        continue;
      }
      const missing = group.memberNodeIds.filter(member => {
        const prerequisite = nodes.get(member);
        if (!prerequisite) return true;
        const memberApplies = condition(prerequisite.conditionId);
        if (memberApplies === false) return false;
        if (memberApplies === null) return true;
        return prerequisite.kind === 'step' ? !check(member).completed
          : !graph.state.declaredRequirementIds.includes(member);
      });
      if (group.mode === 'all' ? missing.length > 0 : missing.length === group.memberNodeIds.length) {
        result.blockedGroups.push({ id: group.id, mode: group.mode, missingNodeIds: missing });
      }
    }
    result.canComplete = !sourceOnly && applies === true && !result.blockedGroups.length && !result.unresolvedConditionIds.length;
    result.completed = result.canComplete && graph.state.completedStepIds.includes(id);
    visiting.delete(id);
    checks.set(id, result);
    return result;
  };
  for (const node of graph.nodes) if (node.kind === 'step') check(node.id);
  return checks;
}
