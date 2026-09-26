export interface RoadmapNode {
  id: string;
  title: string;
  description?: string;
  status?: "not_started" | "in_progress" | "completed";
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RoadmapEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  [key: string]: unknown;
}

export interface Roadmap {
  title?: string;
  description?: string;
  nodes?: RoadmapNode[];
  edges?: RoadmapEdge[];
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}
