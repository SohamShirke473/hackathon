import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completionChecks, type CompletionGraph } from '../src/modules/civic/completion.ts';

function graph(): CompletionGraph {
  return {
    nodes: ['a', 'b', 'c', 'unrelated'].map(id => ({ id, kind: 'step', conditionId: null })),
    requirementGroups: [
      { id: 'ab', targetStepId: 'b', mode: 'all', memberNodeIds: ['a'], conditionId: null },
      { id: 'bc', targetStepId: 'c', mode: 'all', memberNodeIds: ['b'], conditionId: null },
    ],
    edges: [], conditions: [], procedure: { jurisdictionId: 'city' },
    state: { answers: {}, applicantRole: null, completedStepIds: [], declaredRequirementIds: [] },
    evaluation: { warnings: [] },
  };
}

test('chains enforce every ancestor and undo invalidates descendants, not unrelated branches', () => {
  const g = graph();
  let checks = completionChecks(g);
  assert.ok(checks.get('a')!.canComplete);
  assert.equal(checks.get('b')!.canComplete, false);
  assert.equal(checks.get('c')!.canComplete, false);
  g.state.completedStepIds = ['a', 'b', 'c', 'unrelated'];
  assert.ok([...completionChecks(g).values()].every(s => s.completed));
  g.state.completedStepIds = ['b', 'c', 'unrelated'];
  checks = completionChecks(g);
  assert.equal(checks.get('b')!.completed, false);
  assert.equal(checks.get('c')!.completed, false);
  assert.ok(checks.get('unrelated')!.completed);
  assert.deepEqual(g.state.completedStepIds, ['b', 'c', 'unrelated'], 'original declarations are retained');
});

test('joins require all predecessors, alternative groups allow one, and optional groups do not block', () => {
  const g = graph();
  g.requirementGroups = [{ id: 'join', targetStepId: 'c', mode: 'all', memberNodeIds: ['a', 'b'], conditionId: null }];
  g.state.completedStepIds = ['a'];
  assert.equal(completionChecks(g).get('c')!.canComplete, false);
  g.requirementGroups[0].mode = 'any';
  assert.ok(completionChecks(g).get('c')!.canComplete);
  g.state.completedStepIds = [];
  assert.equal(completionChecks(g).get('c')!.canComplete, false);
  for (const classification of ['recommended', 'informational']) {
    g.requirementGroups[0].classification = classification;
    assert.ok(completionChecks(g).get('c')!.canComplete);
  }
});

test('conditional edges wait for an answer and inactive prerequisites are skipped', () => {
  const g = graph();
  g.conditions = [{ id: 'trees', answerKey: 'trees', value: true }];
  g.requirementGroups[0].conditionId = 'trees';
  assert.equal(completionChecks(g).get('b')!.canComplete, false);
  g.state.answers.trees = false;
  assert.ok(completionChecks(g).get('b')!.canComplete);
  g.state.answers.trees = true;
  assert.equal(completionChecks(g).get('b')!.canComplete, false);
  g.requirementGroups[0].conditionId = null;
  g.nodes[0].conditionId = 'trees';
  g.state.answers.trees = false;
  assert.ok(completionChecks(g).get('b')!.canComplete);
  assert.equal(completionChecks(g).get('a')!.canComplete, false);
});

test('required documents and mixed OR alternatives participate in the same completion gate', () => {
  const g = graph();
  g.nodes.push({ id: 'document', kind: 'requirement', conditionId: null });
  g.requirementGroups[0].memberNodeIds = ['a', 'document'];
  g.state.completedStepIds = ['a'];
  assert.equal(completionChecks(g).get('b')!.canComplete, false);
  g.state.declaredRequirementIds = ['document'];
  assert.ok(completionChecks(g).get('b')!.canComplete);
  g.requirementGroups[0].mode = 'any';
  g.state.completedStepIds = [];
  assert.ok(completionChecks(g).get('b')!.canComplete);
});

test('standalone saved arrows, source-only results, dangling references and cycles fail safely', () => {
  const g = graph();
  g.requirementGroups = [];
  g.edges = [{ sourceNodeId: 'a', targetStepId: 'b', requirementGroupId: 'legacy' }];
  assert.equal(completionChecks(g).get('b')!.canComplete, false);
  g.state.completedStepIds = ['a'];
  assert.ok(completionChecks(g).get('b')!.canComplete);
  g.evaluation.warnings = [{ code: 'SOURCE_REVIEW_ONLY' }];
  assert.ok([...completionChecks(g).values()].every(s => !s.canComplete));
  g.evaluation.warnings = [];
  g.edges[0].sourceNodeId = 'missing';
  assert.equal(completionChecks(g).get('b')!.canComplete, false);
  g.edges = [{ sourceNodeId: 'a', targetStepId: 'b', requirementGroupId: 'ab' },
    { sourceNodeId: 'b', targetStepId: 'a', requirementGroupId: 'ba' }];
  g.state.completedStepIds = ['a', 'b'];
  assert.equal(completionChecks(g).get('a')!.completed, false);
  assert.equal(completionChecks(g).get('b')!.completed, false);
});
