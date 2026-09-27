/**
 * Dependency graph of a plan's steps (React Flow + dagre, top to bottom).
 *
 * Selecting a step highlights everything it depends on and everything that
 * depends on it, and dims the rest. The checklist view shows the same data
 * for people who prefer a list.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  type EdgeTypes,
  type Node,
  type NodeTypes,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"

import { useTheme } from "@/components/theme-provider.tsx"
import type { Graph } from "@/lib/api/types.ts"
import {
  relatedSteps,
  stepStatus,
  type PlanView,
} from "@/features/plans/plan-view.ts"
import { StepNode, type StepFlowNode } from "./components/StepNode.tsx"
import {
  DependencyEdge,
  type DependencyFlowEdge,
} from "./components/DependencyEdge.tsx"
import { edgeColor } from "./edge-style.ts"
import { computeGraphLayout } from "./layout/useAutoLayout.ts"

const nodeTypes: NodeTypes = { stepNode: StepNode }
const edgeTypes: EdgeTypes = { dependencyEdge: DependencyEdge }

const LAYOUT = {
  direction: "TB",
  nodeWidth: 260,
  nodeHeight: 156,
  rankSep: 72,
  nodeSep: 40,
} as const

interface RoadmapGraphProps {
  graph: Graph
  view: PlanView
  selectedStepId: string | null
  onSelectStep: (stepId: string) => void
}

export function RoadmapGraph({
  graph,
  view,
  selectedStepId,
  onSelectStep,
}: RoadmapGraphProps) {
  const { resolvedTheme } = useTheme()
  const canvasRef = useRef<HTMLDivElement>(null)
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>(
    {}
  )
  const sourceReview = graph.evaluation.warnings.some(
    (w) => w.code === "SOURCE_REVIEW_ONLY"
  )

  // Layout depends only on the graph's shape, so selecting a step never moves nodes.
  const positions = useMemo(() => {
    const shapeNodes: Node[] = view.steps.map((s) => ({
      id: s.id,
      position: { x: 0, y: 0 },
      data: {},
    }))
    const shapeEdges = view.steps.flatMap((s) =>
      (view.prerequisites.get(s.id) ?? []).map((pre) => ({
        id: `${pre}->${s.id}`,
        source: pre,
        target: s.id,
      }))
    )
    const { nodes } = computeGraphLayout(shapeNodes, shapeEdges, LAYOUT)
    return new Map(nodes.map((n) => [n.id, n]))
  }, [view])

  const related = useMemo(
    () => (selectedStepId ? relatedSteps(view, selectedStepId) : null),
    [view, selectedStepId]
  )

  const nodes: StepFlowNode[] = useMemo(
    () =>
      view.steps.map((step) => {
        const laid = positions.get(step.id)
        return {
          id: step.id,
          type: "stepNode",
          position: moved[step.id] ?? laid?.position ?? { x: 0, y: 0 },
          selected: step.id === selectedStepId,
          dragHandle: ".step-drag-handle",
          sourcePosition: laid?.sourcePosition,
          targetPosition: laid?.targetPosition,
          data: {
            stepId: step.id,
            number: view.stepNumber.get(step.id) ?? 0,
            title: step.title,
            status: stepStatus(view.evaluated.get(step.id)),
            conditional: view.conditionalStepIds.has(step.id),
            selected: step.id === selectedStepId,
            dimmed: related !== null && !related.has(step.id),
            onSelect: onSelectStep,
            sourceReview,
          },
        }
      }),
    [
      view,
      positions,
      moved,
      selectedStepId,
      related,
      onSelectStep,
      sourceReview,
    ]
  )

  const edges: DependencyFlowEdge[] = useMemo(() => {
    const conditions = new Set(
      graph.requirementGroups.filter((g) => g.conditionId).map((g) => g.id)
    )
    const seen = new Set<string>()
    const result: DependencyFlowEdge[] = []

    for (const edge of graph.edges) {
      const source = edge.sourceNodeId
      const target = edge.targetStepId
      if (view.nodeById.get(source)?.kind !== "step") continue
      const key = `${source}->${target}`
      if (seen.has(key)) continue
      seen.add(key)

      const sourceStatus = stepStatus(view.evaluated.get(source)).key
      const onPath =
        related !== null && related.has(source) && related.has(target)
      const data = {
        met: sourceStatus === "done" || sourceStatus === "notNeeded",
        conditional:
          conditions.has(edge.requirementGroupId) ||
          view.conditionalStepIds.has(target),
        highlighted: onPath,
        dimmed: related !== null && !onPath,
      }
      result.push({
        id: key,
        source,
        target,
        type: "dependencyEdge",
        data,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: edgeColor(data),
          width: 16,
          height: 16,
        },
      })
    }
    return result
  }, [graph, view, related])

  return (
    <div
      ref={canvasRef}
      className="relative h-full w-full overflow-hidden rounded-xl border bg-canvas"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        colorMode={resolvedTheme}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable
        nodesFocusable
        edgesFocusable={false}
        onNodeClick={(_event, node) => onSelectStep(node.id)}
        onNodesChange={(changes) => {
          const positions = changes.filter(
            (change) => change.type === "position" && change.position
          )
          if (positions.length)
            setMoved((previous) => {
              const next = { ...previous }
              for (const change of positions)
                if (change.type === "position" && change.position)
                  next[change.id] = change.position
              return next
            })
        }}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.1}
        maxZoom={4}
        zoomOnScroll={false}
        zoomActivationKeyCode="Control"
        zoomOnPinch
        panOnScroll={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
        style={{ background: "transparent" }}
        aria-label="Plan steps and how they depend on each other"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1}
          color="var(--border)"
        />
        <FitCanvas container={canvasRef} />
        <Controls
          showInteractive={false}
          position="top-right"
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          className="[&>button]:!h-11 [&>button]:!w-11"
        />
        <Panel
          position="bottom-left"
          className="max-w-[75%] rounded-md border bg-card/95 px-2 py-1 text-xs text-muted-foreground"
        >
          Click a card for details. Drag its grip to move it. Drag empty space
          to pan; + / − to zoom.
        </Panel>
      </ReactFlow>
    </div>
  )
}

/** Fit after nodes are measured and when the page column changes width. */
function FitCanvas({
  container,
}: {
  container: React.RefObject<HTMLDivElement | null>
}) {
  const ready = useNodesInitialized()
  const { fitView } = useReactFlow()
  useEffect(() => {
    if (!ready || !container.current) return
    let timer: ReturnType<typeof setTimeout>
    const fit = () => {
      clearTimeout(timer)
      timer = setTimeout(
        () => void fitView({ padding: 0.22, maxZoom: 1, duration: 180 }),
        80
      )
    }
    const observer = new ResizeObserver(fit)
    observer.observe(container.current)
    fit()
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [ready, fitView, container])
  return null
}
