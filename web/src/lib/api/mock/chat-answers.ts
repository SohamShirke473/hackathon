/**
 * MOCK assistant for `intent: ask`. Stands in for the backend's AI until
 * POST /api/plans/{planId}/chat exists.
 *
 * Answers only from the plan's saved graph and evaluation, cites the evidence
 * it used, and says "not published" instead of inventing fees or timings —
 * the same rules the real assistant must follow.
 */

import type { Plan, RequirementNode, StepNode } from '../types.ts';

export interface MockAnswer {
  text: string;
  evidenceIds: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'how', 'can', 'why', 'you', 'are', 'get', 'tell', 'will', 'much', 'our', 'its', 'not',
  'what', 'when', 'where', 'which', 'this', 'that', 'with', 'from', 'have', 'does', 'step', 'need', 'about',
  'your', 'mera', 'kya', 'hai',
]);

function words(text: string) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export function answerQuestion(plan: Plan, question: string): MockAnswer {
  const graph = plan.graphJson;
  const steps = graph.nodes.filter((n): n is StepNode => n.kind === 'step');
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const evaluated = new Map(graph.evaluation.steps.map((s) => [s.stepId, s]));
  const numberOf = (id: string) => steps.findIndex((s) => s.id === id) + 1;
  const label = (id: string) => `Step ${numberOf(id)}, “${nodes.get(id)?.title ?? id}”`;
  const q = question.toLowerCase();
  const has = (...keys: string[]) => keys.some((k) => q.includes(k));

  // Which step is the question about? "step 3", or the best title match.
  const numbered = q.match(/step\s*(\d+)/);
  let step: StepNode | undefined = numbered ? steps[Number(numbered[1]) - 1] : undefined;
  if (!step) {
    const asked = new Set(words(question));
    let best = 0;
    for (const s of steps) {
      const score = words(s.title).filter((w) => asked.has(w)).length;
      if (score > best) {
        best = score;
        step = s;
      }
    }
  }

  const documentsFor = (stepId: string) => {
    const conditions = new Map(graph.conditions.map((c) => [c.id, c]));
    return graph.requirementGroups
      .filter((g) => g.targetStepId === stepId)
      .filter((g) => {
        const c = g.conditionId ? conditions.get(g.conditionId) : undefined;
        return !c || graph.state.answers[c.answerKey] === c.value;
      })
      .map((g) => ({
        mode: g.mode,
        items: g.memberNodeIds.map((id) => nodes.get(id)).filter((n): n is RequirementNode => n?.kind === 'requirement'),
      }))
      .filter((g) => g.items.length > 0);
  };

  const describeDocuments = (stepId: string) =>
    documentsFor(stepId)
      .map(({ mode, items }) => {
        const list = items
          .map((i) => `• ${i.title}${graph.state.declaredRequirementIds.includes(i.id) ? ' (you have this)' : ''}`)
          .join('\n');
        return `${mode === 'any' ? 'Any one of these' : 'All of these'}:\n${list}`;
      })
      .join('\n\n');

  // --- Time --------------------------------------------------------------------
  if (has('how long', 'time', ' days', 'weeks', 'kitne din', 'duration', 'when will')) {
    return {
      text:
        'The sources for this plan don’t publish processing times, so I can’t estimate how long it will take. ' +
        `What I can say: ${graph.parallelGroups.length > 0 ? 'some steps can be done at the same time, which saves time — ' : ''}` +
        'check the map for steps marked “Ready to do”.',
      evidenceIds: [],
    };
  }

  // --- Documents -----------------------------------------------------------
  if (has('document', 'paper', 'docs', 'kagaz', 'proof', 'bring')) {
    const targets = step ? [step.id] : graph.evaluation.nextActionIds;
    const parts = targets.map((id) => {
      const docs = describeDocuments(id);
      return docs ? `For ${label(id)}:\n${docs}` : `${label(id)} has no documents listed.`;
    });
    return {
      text: parts.length
        ? `${parts.join('\n\n')}\n\nTick the ones you have in the step’s Documents tab.`
        : 'There are no steps you can start right now, so there are no documents to collect yet.',
      evidenceIds: targets.flatMap((id) => (nodes.get(id) as StepNode | undefined)?.evidenceIds ?? []),
    };
  }

  // --- Fees ------------------------------------------------------------------
  if (has('fee', 'cost', 'price', 'pay', 'kitna', 'paisa', 'charge', '₹')) {
    const applicable = steps.filter((s) => evaluated.get(s.id)?.applicability !== 'not_applicable');
    const lines = applicable.map((s) =>
      s.fee.status === 'published' && s.fee.amount !== null
        ? `• ${label(s.id)}: ₹${s.fee.amount.toLocaleString('en-IN')}${s.fee.note ? ` — ${s.fee.note}` : ''}`
        : `• ${label(s.id)}: not published`
    );
    const unknown = applicable.filter((s) => s.fee.status !== 'published').length;
    return {
      text: `Here is what the sources say about fees:\n${lines.join('\n')}${
        unknown ? `\n\n${unknown} step${unknown === 1 ? ' has' : 's have'} no published fee, so I can’t give you a total.` : ''
      }`,
      evidenceIds: applicable.flatMap((s) => s.fee.evidenceIds),
    };
  }

  // --- Where to go ---------------------------------------------------------------
  if (has('where', 'office', 'kaha', 'website', 'apply', 'online') && step) {
    const place = step.office ? `${step.office.name}${step.office.address ? `, ${step.office.address}` : ''}` : step.department?.name;
    return {
      text: `${label(step.id)} is handled by ${place ?? 'an office that isn’t named in the sources'}.${
        step.applicationUrl ? `\nOfficial website: ${step.applicationUrl}` : ''
      }`,
      evidenceIds: step.evidenceIds,
    };
  }

  // --- Progress --------------------------------------------------------------------------
  if (has('progress', 'status', 'how far', 'done so far', 'kitna hua')) {
    const { completed, total, percent } = graph.evaluation.progress;
    return {
      text: `You have completed ${completed} of ${total} steps (${percent ?? 0}%).${
        graph.evaluation.nextActionIds.length ? `\nNext: ${graph.evaluation.nextActionIds.map(label).join('; ')}.` : ''
      }`,
      evidenceIds: [],
    };
  }

  // --- What next (also the default for "what should I do") -----------------------------------
  if (has('next', 'first', 'start', 'now', 'what should', 'pehle', 'shuru', 'begin', 'kya karu')) {
    const next = graph.evaluation.nextActionIds;
    if (next.length === 0) {
      return {
        text: 'Nothing can be started right now. Either earlier steps are still pending, or a question needs an answer.',
        evidenceIds: [],
      };
    }
    const lines = next.map((id) => `• ${label(id)} — ${evaluated.get(id)?.statusLabel ?? ''}`);
    return {
      text: `You can do ${next.length === 1 ? 'this now' : 'these now, in any order'}:\n${lines.join('\n')}`,
      evidenceIds: next.flatMap((id) => (nodes.get(id) as StepNode | undefined)?.evidenceIds ?? []),
    };
  }

  // --- Why blocked / about one step ---------------------------------------------------
  if (step) {
    const e = evaluated.get(step.id);
    const missing = (e?.unmetGroups ?? []).flatMap((g) => g.missingNodeIds);
    const missingSteps = missing.filter((id) => nodes.get(id)?.kind === 'step');
    const missingDocs = missing.filter((id) => nodes.get(id)?.kind === 'requirement');
    let text: string;
    if (e?.applicability === 'not_applicable') {
      text = `${label(step.id)} is not needed for you, based on your answers.`;
    } else if (e?.applicability === 'unknown' || e?.trafficLight === 'UNKNOWN') {
      const cond = graph.conditions.find((c) => e?.unresolvedConditionIds.includes(c.id));
      const qn = graph.questions.find((x) => x.id === cond?.answerKey);
      const ask = `Please answer: “${qn?.text ?? 'the remaining question'}” (use “Change answers”).`;
      text =
        e?.applicability === 'unknown'
          ? `I can’t tell yet whether ${label(step.id)} applies to you. ${ask}`
          : `${label(step.id)} depends on a question you haven’t answered yet. ${ask}`;
    } else if (e?.completed) {
      text = `You marked ${label(step.id)} as done.`;
    } else if (missingSteps.length > 0) {
      text = `${label(step.id)} is blocked. First complete ${missingSteps.map(label).join(' and ')}.`;
    } else if (missingDocs.length > 0) {
      text = `${label(step.id)} is waiting on documents:\n${describeDocuments(step.id)}`;
    } else {
      text = `${label(step.id)} is ready — you can start it now.\n\n${step.description}`;
    }
    return { text, evidenceIds: step.evidenceIds };
  }

  return {
    text:
      'I can answer questions about this plan, for example:\n' +
      '• What should I do first?\n• Why is step 3 blocked?\n• Which documents do I need?\n• How much will it cost?\n\n' +
      'I only use the sources attached to this plan, so for anything else please check the official website.',
    evidenceIds: [],
  };
}
