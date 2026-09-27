import { memo } from 'react';
import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';

import { edgeColor, type DependencyEdgeData } from '../edge-style.ts';

export type DependencyFlowEdge = Edge<DependencyEdgeData, 'dependencyEdge'>;

/** Solid for normal dependencies, dashed for conditional ones (design doc §8). */
export const DependencyEdge = memo(function DependencyEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<DependencyFlowEdge>) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 14 });

  return (
    <BaseEdge
      id={id}
      path={path}
      markerEnd={markerEnd}
      style={{
        stroke: edgeColor(data),
        strokeWidth: data?.highlighted ? 2.5 : 1.75,
        strokeDasharray: data?.conditional ? '6 5' : undefined,
        opacity: data?.dimmed ? 0.2 : 1,
        transition: 'opacity 150ms',
      }}
    />
  );
});
