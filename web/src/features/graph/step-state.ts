import type { DependencyType, RoadmapStep } from './types.ts';

export type StepVisualKey = 'ready' | 'blocked' | 'done' | 'needsInfo' | 'notRequired';

export interface StepVisualState {
  key: StepVisualKey;
  label: string;
  accentBorder: string;
  badge: string;
  dot: string;
}

const VISUALS: Record<StepVisualKey, Omit<StepVisualState, 'key'>> = {
  done: {
    label: 'Done',
    accentBorder: 'border-l-primary',
    badge: 'bg-primary/10 text-primary',
    dot: 'bg-primary',
  },
  ready: {
    label: 'Ready',
    accentBorder: 'border-l-emerald-500',
    badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  blocked: {
    label: 'Blocked',
    accentBorder: 'border-l-rose-500',
    badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
    dot: 'bg-rose-500',
  },
  needsInfo: {
    label: 'Needs your answer',
    accentBorder: 'border-l-amber-500',
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  notRequired: {
    label: 'Not required',
    accentBorder: 'border-l-muted-foreground/30',
    badge: 'bg-muted text-muted-foreground',
    dot: 'bg-muted-foreground/50',
  },
};

export function getStepVisualKey(step: RoadmapStep): StepVisualKey {
  if (step.applicability === 'not_applicable') return 'notRequired';
  if (step.applicability === 'unknown_condition') return 'needsInfo';
  if (step.isCompleted) return 'done';
  if (step.readiness === 'blocked') return 'blocked';
  return 'ready';
}

export function getStepVisualState(step: RoadmapStep): StepVisualState {
  const key = getStepVisualKey(step);
  return { key, ...VISUALS[key] };
}

export const LEGEND_ITEMS: { key: StepVisualKey; label: string; dot: string }[] = (
  ['ready', 'blocked', 'done', 'needsInfo', 'notRequired'] as const
).map((key) => ({ key, label: VISUALS[key].label, dot: VISUALS[key].dot }));

export const EDGE_COLORS = {
  met: '#10b981',
  blocked: '#f43f5e',
  alternative: '#0ea5e9',
} as const;

export function getEdgeColor(data?: { dependencyType: DependencyType; isBlocked: boolean }) {
  if (data?.dependencyType === 'alternative_or') return EDGE_COLORS.alternative;
  return data?.isBlocked ? EDGE_COLORS.blocked : EDGE_COLORS.met;
}
