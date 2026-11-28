import { dijkstra } from './dijkstra.js';
export function buildMultimodalRouter(nodes, edges) {
  const vertices = nodes.flatMap(n => n.modes.map(mode => `${n.id}:${mode}`));
  const expanded = [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const edge of edges) for (const [mode, cost] of Object.entries(edge.costs)) {
    if (!byId.get(edge.source)?.modes.includes(mode) || !byId.get(edge.target)?.modes.includes(mode)) throw new Error('Mode is incompatible with the nodes');
    const add = (source, target, reversed) => expanded.push({ source: `${source}:${mode}`, target: `${target}:${mode}`, cost, mode, distance_meters: edge.distance_meters, geometry: reversed ? { ...edge.geometry, coordinates: [...edge.geometry.coordinates].reverse() } : edge.geometry, edge_id: edge.id });
    add(edge.source, edge.target, false);
    if (!edge.directed) add(edge.target, edge.source, true);
  }
  for (const node of nodes) if (node.kind === 'parking' && node.modes.includes('car') && node.modes.includes('walk')) expanded.push({ source: `${node.id}:car`, target: `${node.id}:walk`, cost: node.transition_seconds, mode: 'transition', distance_meters: 0, geometry: null, instruction: `Park at ${node.name}, then continue on foot.` });
  return dijkstra(vertices, expanded);
}
