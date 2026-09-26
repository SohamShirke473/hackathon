/**
 * Interactive React Flow roadmap graph.
 *
 * - Dagre auto-layout, top to bottom
 * - Click a step to select it (details are shown by the enclosing page)
 * - Tick a step's checkbox to toggle self-reported completion
 * - Legend for step states and dependency lines
 */

import { useCallback, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type EdgeTypes,
  type NodeMouseHandler,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { useTheme } from '@/components/theme-provider.tsx';
import type { RoadmapGraphProps } from './types.ts';
import { StepNode, type StepFlowNode } from './components/StepNode.tsx';
import { DependencyEdge, type DependencyFlowEdge } from './components/DependencyEdge.tsx';
import { computeGraphLayout } from './layout/useAutoLayout.ts';
import { EDGE_COLORS, LEGEND_ITEMS, getEdgeColor } from './step-state.ts';

const nodeTypes: NodeTypes = { stepNode: StepNode };
const edgeTypes: EdgeTypes = { dependencyEdge: DependencyEdge };

const LAYOUT = { direction: 'TB', nodeWidth: 260, nodeHeight: 132, rankSep: 70, nodeSep: 36 } as const;

export function RoadmapGraph({
  roadmap,
  selectedStepId,
  onSelectStep,
  onToggleStepComplete,
  className = 'h-full w-full min-h-[480px]',
  readOnly = false,
}: RoadmapGraphProps) {
  const { resolvedTheme } = useTheme();

  const rawNodes: StepFlowNode[] = useMemo(
    () =>
      roadmap.steps.map((step) => ({
        id: step.id,
        type: 'stepNode',
        position: { x: 0, y: 0 }, // Assigned by the layout engine
        data: {
          step,
          isSelected: step.id === selectedStepId,
          onToggleComplete: readOnly ? undefined : onToggleStepComplete,
        },
      })),
    [roadmap.steps, selectedStepId, onToggleStepComplete, readOnly]
  );

  const rawEdges: DependencyFlowEdge[] = useMemo(
    () =>
      roadmap.dependencies.map((dep) => {
        const data = { dependencyType: dep.dependencyType, isBlocked: dep.isBlocked };
        return {
          id: dep.id,
          source: dep.sourceStepId,
          target: dep.targetStepId,
          type: 'dependencyEdge',
          markerEnd: { type: MarkerType.ArrowClosed, color: getEdgeColor(data), width: 14, height: 14 },
          data,
        };
      }),
    [roadmap.dependencies]
  );

  const { nodes, edges } = useMemo(
    () => computeGraphLayout(rawNodes, rawEdges, LAYOUT),
    [rawNodes, rawEdges]
  );

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => onSelectStep(node.id),
    [onSelectStep]
  );

  return (
    <div className={`relative overflow-hidden rounded-xl border bg-muted/30 ${className}`}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={handleNodeClick}
        colorMode={resolvedTheme}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        fitView
        fitViewOptions={{ padding: 0.15 }}
        minZoom={0.3}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        style={{ background: 'transparent' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} className="!text-muted-foreground/30" color="currentColor" />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-5rem)] flex-col gap-1.5 rounded-lg border bg-background/90 px-3 py-2 text-[11px] shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {LEGEND_ITEMS.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className={`h-2 w-2 rounded-full ${item.dot}`} />
              {item.label}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          <LegendLine color={EDGE_COLORS.met} label="Prerequisite met" />
          <LegendLine color={EDGE_COLORS.blocked} dashed label="Waiting on" />
          <LegendLine color={EDGE_COLORS.alternative} label="Either document works" />
        </div>
      </div>
    </div>
  );
}

function LegendLine({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="18" height="6" aria-hidden="true">
        <line x1="0" y1="3" x2="18" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '4 3' : undefined} />
      </svg>
      {label}
    </span>
  );
}

export default RoadmapGraph;
