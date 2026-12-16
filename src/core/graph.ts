import type { Graph, NodeType } from './types';

/**
 * Прибирає приховані вузли разом з їхніми з'єднаннями.
 * Layout отримує вже відфільтрований граф, тому колонки стискаються самі.
 */
export function pruneGraph(graph: Graph, hidden: ReadonlySet<string>): Graph {
  if (hidden.size === 0) return graph;
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => !hidden.has(n.id)),
    connections: graph.connections.filter((c) => !hidden.has(c.from) && !hidden.has(c.to)),
  };
}

export function nodeTypeMap(graph: Graph): Record<string, NodeType> {
  return Object.fromEntries(graph.nodes.map((n) => [n.id, n.type]));
}
