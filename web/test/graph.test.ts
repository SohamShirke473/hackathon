import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { computeGraphLayout } from '../src/features/graph/layout/useAutoLayout.ts';
import { buildPlanView, canCompleteStep, documentGroupsFor, stepStatus } from '../src/features/plans/plan-view.ts';
import type { Graph } from '../src/lib/api/types.ts';
const spec = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'));
const graph: Graph = spec.components.examples.Graph.value;
const step = graph.nodes.find(n => n.kind === 'step')!;
const evaluated = graph.evaluation.steps[0];

test('document checklists exclude non-document prerequisites and retain alternative groups', () => {
  const fixture = structuredClone(graph);
  const document = graph.nodes.find(n => n.kind === 'requirement' && n.requirementKind === 'document')!;
  assert.ok(document, 'example must contain a document');
  fixture.nodes = [step, { ...document, id: 'doc-a' }, { ...document, id: 'doc-b' },
    { ...document, id: 'precondition', kind: 'requirement', requirementKind: 'prerequisite' }];
  fixture.requirementGroups = [
    { id: 'options', targetStepId: step.id, memberNodeIds: ['doc-a', 'doc-b', 'precondition', step.id], mode: 'any', conditionId: null, classification: 'required', evidenceIds: [] },
    { id: 'prerequisites', targetStepId: step.id, memberNodeIds: ['precondition'], mode: 'all', conditionId: null, evidenceIds: [] },
  ];
  const result = documentGroupsFor(fixture, buildPlanView(fixture), step.id);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].items.map(item => item.id), ['doc-a', 'doc-b']);
  assert.equal(result[0].group.mode, 'any');
  assert.equal(result[0].group.classification, 'required');
});

test('completion requires predecessors while source verification stays independent', () => {
  const fixture = structuredClone(graph);
  fixture.nodes = ['first', 'next'].map(id => ({ ...step, id, conditionId: null, actionable: false }));
  fixture.requirementGroups = [{ id: 'before', targetStepId: 'next', mode: 'all', memberNodeIds: ['first'], conditionId: null, evidenceIds: [] }];
  fixture.edges = [{ id: 'edge', sourceNodeId: 'first', targetStepId: 'next', requirementGroupId: 'before', evidenceIds: [] }];
  fixture.evaluation.steps = ['first', 'next'].map(stepId => ({ ...evaluated, stepId, trafficLight: 'UNKNOWN', readiness: 'needs_information', completed: false }));
  fixture.state.completedStepIds = [];
  let view = buildPlanView(fixture);
  assert.ok(canCompleteStep(view.steps[0], view));
  assert.equal(canCompleteStep(view.steps[1], view), false);
  fixture.state.completedStepIds = ['first'];
  view = buildPlanView(fixture);
  assert.ok(canCompleteStep(view.steps[1], view));
  fixture.state.completedStepIds = ['next'];
  view = buildPlanView(fixture);
  assert.equal(view.evaluated.get('next')?.completed, false, 'invalid saved completion cannot render as done');
  assert.ok(view.recordedCompletionIds.has('next'), 'keep the original declaration for undo');
  fixture.evaluation.warnings.push({ code: 'SOURCE_REVIEW_ONLY', message: 'Source list', nodeIds: [], evidenceIds: [] });
  view = buildPlanView(fixture);
  assert.equal(canCompleteStep(view.steps[0], view), false);
});
test('preparation means prerequisites first rather than a completed step', () => {
  assert.equal(stepStatus({ ...evaluated, completed: false, applicability: 'applicable', trafficLight: 'PREPARE' }).label, 'Prerequisites first');
});
test('saved recommended draft arrows lock both checklist and details through the shared view', () => {
  const fixture = structuredClone(graph);
  fixture.nodes = ['first', 'next'].map(id => ({ ...step, id, conditionId: null, actionable: false }));
  fixture.requirementGroups = [{ id: 'draft_order_1', targetStepId: 'next', mode: 'all', classification: 'recommended', memberNodeIds: ['first'], conditionId: null, evidenceIds: [] }];
  fixture.edges = [{ id: 'draft_order_1', sourceNodeId: 'first', targetStepId: 'next', requirementGroupId: 'draft_order_1', evidenceIds: [] }];
  fixture.state.completedStepIds = [];
  let view = buildPlanView(JSON.parse(JSON.stringify(fixture)));
  assert.equal(canCompleteStep(view.steps.find(s => s.id === 'next')!, view), false);
  fixture.state.completedStepIds = ['first'];
  view = buildPlanView(fixture);
  assert.equal(canCompleteStep(view.steps.find(s => s.id === 'next')!, view), true);
});
test('unconnected cards use multiple rows without fabricated edges', () => {
  const nodes = Array.from({ length: 6 }, (_, i) => ({ id: String(i), data: {}, position: { x: 0, y: 0 } }));
  const result = computeGraphLayout(nodes, [], { direction: 'TB', nodeWidth: 260, nodeHeight: 156 });
  assert.equal(result.edges.length, 0);
  assert.equal(new Set(result.nodes.map(n => n.position.y)).size, 2);
  assert.equal(new Set(result.nodes.map(n => `${n.position.x}:${n.position.y}`)).size, 6);
});
test('saved prerequisite edges stay intact and run from top to bottom', () => {
  const nodes = ['first', 'next'].map(id => ({ id, data: {}, position: { x: 0, y: 0 } }));
  const edges = [{ id: 'dependency', source: 'first', target: 'next' }];
  const result = computeGraphLayout(nodes, edges, { direction: 'TB' });
  assert.deepEqual(result.edges, edges);
  assert.ok(result.nodes[0].position.y < result.nodes[1].position.y);
});

test('shuffled branch and join steps share dependency order in map and checklist without adding edges', () => {
  const fixture: Graph = structuredClone(graph);
  fixture.nodes = ['finish', 'records', 'start', 'form'].map(id => ({ ...step, id, title: `9. ${id}` }));
  fixture.requirementGroups = [
    { id: 'records_pre', targetStepId: 'records', memberNodeIds: ['start'] },
    { id: 'form_pre', targetStepId: 'form', memberNodeIds: ['start'] },
    { id: 'finish_pre', targetStepId: 'finish', memberNodeIds: ['records', 'form'] },
  ].map(group => ({ ...group, mode: 'all', conditionId: null, evidenceIds: [] }));
  fixture.edges = fixture.requirementGroups.flatMap(group => group.memberNodeIds.map(sourceNodeId => ({
    id: `${sourceNodeId}-${group.targetStepId}`, sourceNodeId, targetStepId: group.targetStepId,
    requirementGroupId: group.id, evidenceIds: [],
  })));
  const before = structuredClone(fixture);
  const view = buildPlanView(fixture);
  assert.deepEqual(view.steps.map(s => s.id), ['start', 'records', 'form', 'finish']);
  assert.deepEqual(view.steps.map(s => view.stepNumber.get(s.id)), [1, 2, 3, 4]);
  assert.deepEqual(view.steps.map(s => s.title), ['start', 'records', 'form', 'finish']);
  const layout = computeGraphLayout(
    view.steps.map(s => ({ id: s.id, data: {}, position: { x: 0, y: 0 } })),
    fixture.edges.map(e => ({ id: e.id, source: e.sourceNodeId, target: e.targetStepId })),
    { direction: 'TB', orderSiblings: true },
  );
  const positions = new Map(layout.nodes.map(n => [n.id, n.position]));
  for (const edge of layout.edges) assert.ok(positions.get(edge.source)!.y < positions.get(edge.target)!.y);
  assert.equal(positions.get('records')!.y, positions.get('form')!.y);
  assert.ok(positions.get('records')!.x < positions.get('form')!.x, 'same-rank step numbers read left to right');
  assert.deepEqual(fixture, before, 'display ordering must not mutate saved evidence or state');
  assert.equal(layout.edges.length, 4, 'sibling numbering must not create an extra dependency');
});

test('disconnected actions retain stable numbering and invalid legacy cycles do not hide cards', () => {
  const fixture: Graph = { ...graph, nodes: ['b', 'a'].map(id => ({ ...step, id })), edges: [], requirementGroups: [] };
  assert.deepEqual(buildPlanView(fixture).steps.map(s => s.id), ['b', 'a']);
  fixture.requirementGroups = ['a', 'b'].map((id, index) => ({ id, targetStepId: id,
    mode: 'all', memberNodeIds: [index === 0 ? 'b' : 'a'], conditionId: null, evidenceIds: [] }));
  assert.deepEqual(buildPlanView(fixture).steps.map(s => s.id), ['b', 'a']);
});
