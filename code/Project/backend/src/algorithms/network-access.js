import { haversine, lineLength, projectOnLine, sliceLine } from './geo.js';

const endpoint = (edge, end) => ({
  coordinate: end ? edge.geometry.coordinates.at(-1) : edge.geometry.coordinates[0],
  along: end ? lineLength(edge.geometry.coordinates) : 0,
  segment: end ? edge.geometry.coordinates.length - 2 : 0
});

export function partialEdge(edge, mode, from, to) {
  const total = lineLength(edge.geometry.coordinates);
  const fraction = total ? Math.abs(to.along - from.along) / total : 0;
  return { mode, kind: 'network', edge_id: edge.id, duration_seconds: edge.costs[mode] * fraction, distance_meters: edge.distance_meters * fraction, geometry: { type: 'LineString', coordinates: sliceLine(edge.geometry.coordinates, from, to) } };
}

// Attach virtual endpoints without changing the graph or its Dijkstra search cache.
export function attachToNetwork(graph, position, mode, arriving = false, explicitId = null) {
  const nodes = graph.nodes.filter(n => n.modes.includes(mode) && (!explicitId || n.id === explicitId));
  const exact = nodes.find(n => haversine(n, position) < 0.02);
  if (explicitId || exact) {
    const node = exact || nodes[0];
    if (!node) return [];
    return [{ coordinate: [node.lng, node.lat], distance: haversine(node, position), candidates: [{ state: `${node.id}:${mode}`, cost: 0, segment: null }] }];
  }
  const projections = graph.edges.filter(e => Number.isFinite(e.costs[mode])).map(edge => ({ edge, ...projectOnLine(position, edge.geometry.coordinates) }));
  const nearest = Math.min(...projections.map(p => p.distance));
  return projections.filter(p => p.distance <= nearest + 0.02).map(p => {
    const candidates = [];
    const add = (nodeId, end) => {
      const segment = partialEdge(p.edge, mode, arriving ? end : p, arriving ? p : end);
      candidates.push({ state: `${nodeId}:${mode}`, cost: segment.duration_seconds, segment });
    };
    if (arriving) {
      add(p.edge.source, endpoint(p.edge, false));
      if (!p.edge.directed) add(p.edge.target, endpoint(p.edge, true));
    } else {
      add(p.edge.target, endpoint(p.edge, true));
      if (!p.edge.directed) add(p.edge.source, endpoint(p.edge, false));
    }
    return { ...p, candidates };
  });
}

export function accessSegment(position, attachment, speed, arriving = false) {
  if (attachment.distance < 0.02) return null;
  const coordinates = [[position.lng, position.lat], attachment.coordinate];
  return { mode: 'walk', kind: 'access', duration_seconds: attachment.distance / speed, distance_meters: attachment.distance, geometry: { type: 'LineString', coordinates: arriving ? coordinates.reverse() : coordinates } };
}
