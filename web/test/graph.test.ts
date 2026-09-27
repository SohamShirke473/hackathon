import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { computeGraphLayout } from '../src/features/graph/layout/useAutoLayout.ts';
import { canCompleteStep, stepStatus } from '../src/features/plans/plan-view.ts';
import type { Graph, EvaluatedStep } from '../src/lib/api/types.ts';
const spec = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'));
const graph: Graph = spec.components.examples.Graph.value;
const step = graph.nodes.find(n => n.kind === 'step')!;
const evaluated = graph.evaluation.steps[0];

test('only an actionable ready procedure step can be completed', () => {
  const ready: EvaluatedStep = { ...evaluated, applicability: 'applicable', readiness: 'ready', trafficLight: 'READY', completed: false };
  assert.ok(canCompleteStep({ ...step, actionable: true }, ready));
  for (const trafficLight of ['UNKNOWN', 'BLOCKED', 'PREPARE'] as const) {
    const status: EvaluatedStep = { ...ready, trafficLight, readiness: trafficLight === 'UNKNOWN' ? 'needs_information' : 'blocked' };
    assert.equal(canCompleteStep(step, status), false);
  }
  assert.equal(canCompleteStep(step, ready, true), false);
  assert.equal(canCompleteStep(step, { ...ready, trafficLight: 'UNKNOWN' }), false);
  assert.equal(canCompleteStep({ ...step, actionable: false }, ready), false);
  assert.equal(canCompleteStep(step, { ...ready, applicability: 'unknown' }), false);
});
test('preparation means prerequisites first rather than a completed step', () => {
  assert.equal(stepStatus({ ...evaluated, completed: false, applicability: 'applicable', trafficLight: 'PREPARE' }).label, 'Prerequisites first');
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
