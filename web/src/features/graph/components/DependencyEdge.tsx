import { memo } from 'react';
import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { DependencyType } from '../types.ts';
import { getEdgeColor } from '../step-state.ts';

export interface DependencyEdgeCustomData extends Record<string, unknown> {
  dependencyType: DependencyType;
  isBlocked: boolean;
}

export type DependencyFlowEdge = Edge<DependencyEdgeCustomData, 'dependencyEdge'>;

export const DependencyEdge = memo(function DependencyEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}: EdgeProps<DependencyFlowEdge>) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  return (
    <BaseEdge
      id={id}
      path={path}
      markerEnd={markerEnd}
      style={{
        ...style,
        stroke: getEdgeColor(data),
        strokeWidth: 2,
        strokeDasharray: data?.isBlocked ? '6 4' : undefined,
        opacity: data?.isBlocked ? 0.8 : 1,
      }}
    />
  );
});
