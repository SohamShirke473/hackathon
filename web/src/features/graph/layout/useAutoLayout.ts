/**
 * Automatic DAG layout for dependency roadmaps, using @dagrejs/dagre.
 */

import dagre from "@dagrejs/dagre"
import { Position, type Edge, type Node } from "@xyflow/react"
import { useMemo } from "react"

export interface LayoutOptions {
  direction?: "LR" | "TB"
  nodeWidth?: number
  nodeHeight?: number
  rankSep?: number // Distance between successive ranks
  nodeSep?: number // Distance between sibling nodes in the same rank
  orderSiblings?: boolean // Keep numbered siblings in their display order
}

export function computeGraphLayout<N extends Node, E extends Edge>(
  nodes: N[],
  edges: E[],
  options: LayoutOptions = {}
): { nodes: N[]; edges: E[] } {
  const {
    direction = "LR",
    nodeWidth = 330,
    nodeHeight = 180,
    rankSep = 110,
    nodeSep = 60,
    orderSiblings = false,
  } = options

  if (nodes.length === 0) {
    return { nodes: [], edges: [] }
  }

  // A source collection has no established order. Lay it out as a compact grid,
  // rather than dagre's very wide single rank; never manufacture dependencies.
  if (edges.length === 0) {
    const columns = Math.min(3, Math.ceil(Math.sqrt(nodes.length)))
    return {
      edges,
      nodes: nodes.map((node, index) => ({
        ...node,
        targetPosition: Position.Top,
        sourcePosition: Position.Bottom,
        position: {
          x: (index % columns) * (nodeWidth + nodeSep),
          y: Math.floor(index / columns) * (nodeHeight + rankSep),
        },
      })),
    }
  }

  const dagreGraph = new dagre.graphlib.Graph()
  dagreGraph.setDefaultEdgeLabel(() => ({}))

  const isHorizontal = direction === "LR"

  dagreGraph.setGraph({
    rankdir: direction,
    ranksep: rankSep,
    nodesep: nodeSep,
    marginx: 40,
    marginy: 40,
  })

  nodes.forEach((node) => {
    const width = node.measured?.width ?? nodeWidth
    const height = node.measured?.height ?? nodeHeight
    dagreGraph.setNode(node.id, { width, height })
  })

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target)
  })

  dagre.layout(dagreGraph)

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id)
    const width = node.measured?.width ?? nodeWidth
    const height = node.measured?.height ?? nodeHeight

    return {
      ...node,
      targetPosition: isHorizontal ? Position.Left : Position.Top,
      sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
      position: {
        x: nodeWithPosition ? nodeWithPosition.x - width / 2 : 0,
        y: nodeWithPosition ? nodeWithPosition.y - height / 2 : 0,
      },
    }
  })

  // Dagre may reverse a rank to reduce crossings. For a numbered checklist,
  // preserve the input order within each rank without inventing any edges.
  if (orderSiblings) {
    const ranks = new Map<number, typeof layoutedNodes>();
    for (const node of layoutedNodes) {
      const rank = isHorizontal ? node.position.x : node.position.y;
      ranks.set(rank, [...(ranks.get(rank) ?? []), node]);
    }
    for (const siblings of ranks.values()) {
      let cursor = Math.min(...siblings.map(node => isHorizontal ? node.position.y : node.position.x));
      for (const node of siblings) {
        if (isHorizontal) node.position.y = cursor;
        else node.position.x = cursor;
        cursor += (isHorizontal ? node.measured?.height ?? nodeHeight : node.measured?.width ?? nodeWidth) + nodeSep;
      }
    }
  }

  return { nodes: layoutedNodes, edges }
}

export function useAutoLayout<N extends Node, E extends Edge>(
  nodes: N[],
  edges: E[],
  options: LayoutOptions = {}
) {
  const { direction, nodeWidth, nodeHeight, rankSep, nodeSep, orderSiblings } = options
  return useMemo(
    () =>
      computeGraphLayout(nodes, edges, {
        direction,
        nodeWidth,
        nodeHeight,
        rankSep,
        nodeSep,
        orderSiblings,
      }),
    [nodes, edges, direction, nodeWidth, nodeHeight, rankSep, nodeSep, orderSiblings]
  )
}
