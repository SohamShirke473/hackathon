export interface DependencyEdgeData extends Record<string, unknown> {
  /** The prerequisite is done (or not needed). */
  met: boolean;
  /** Only applies depending on the user's answers. */
  conditional: boolean;
  highlighted: boolean;
  dimmed: boolean;
}

export function edgeColor(data?: DependencyEdgeData) {
  if (data?.highlighted) return 'var(--primary)';
  return data?.met ? 'var(--success)' : 'var(--muted-foreground)';
}
