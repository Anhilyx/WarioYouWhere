import { randomUUID } from 'node:crypto';
import { haversine, lineLength, projectOnLine, sliceLine } from '../algorithms/geo.js';
import { encode, decode } from '../repositories/catalog-repository.js';
import { httpError } from '../middleware/validation.js';

// Create drawn paths and their junctions in one graph-version transaction.
export async function createConnection(db, state, data, maxNodes) {
  const nodes = state.nodes.map(n => ({ ...n, modes: [...n.modes] }));
  let edges = state.edges.map(e => ({ ...e }));
  const required = Object.keys(data.costs);
  const at = coordinate => ({ lng: coordinate[0], lat: coordinate[1] });
  return db.transaction(async trx => {
    const buildings = (await trx('buildings')).map(decode);
    async function junction(coordinate) {
      const position = at(coordinate);
      const existing = nodes.filter(n => required.every(m => n.modes.includes(m))).sort((a, b) => haversine(a, position) - haversine(b, position))[0];
      if (existing && haversine(existing, position) < 3 && (edges.some(e => e.source === existing.id || e.target === existing.id) || existing.building_id)) return existing;
      if (nodes.length >= maxNodes) throw httpError(422, 'The local graph node limit has been reached.');
      // OSM can store coincident walking and driving edges separately.
      const projections = edges.filter(e => required.some(m => e.costs[m] !== undefined)).map(edge => ({ edge, ...projectOnLine(position, edge.geometry.coordinates) }));
      const nearest = projections.filter(p => required.every(mode => projections.some(other => other.edge.costs[mode] !== undefined && haversine(at(other.coordinate), at(p.coordinate)) < .05))).sort((a, b) => a.distance - b.distance)[0];
      const building = buildings.find(b => haversine(position, b) <= 8);
      if ((!nearest || nearest.distance >= 3) && !building) throw httpError(400, 'Both route ends must connect to a compatible road or a building.');
      const onRoad = nearest?.distance < 3;
      const point = onRoad ? nearest.coordinate : building ? [building.lng, building.lat] : coordinate;
      const intersected = edges.map(edge => ({ edge, ...projectOnLine(at(point), edge.geometry.coordinates) })).filter(p => p.distance < 0.05 && p.along > 0.02 && p.total - p.along > 0.02);
      const modes = [...new Set([...required, ...(!onRoad ? ['walk'] : []), ...intersected.flatMap(p => Object.keys(p.edge.costs))])];
      const node = { id: randomUUID(), name: building && !onRoad ? building.name : 'Junction', ...at(point), modes, kind: building && !onRoad ? 'path' : modes.includes('car') ? 'road' : 'path', transition_seconds: 120, building_id: building && !onRoad ? building.id : null };
      await trx('graph_nodes').insert(encode(node)); nodes.push(node);
      for (const p of intersected) {
        const old = p.edge, coordinates = old.geometry.coordinates;
        const first = { coordinate: coordinates[0], along: 0, segment: 0 };
        const last = { coordinate: coordinates.at(-1), along: p.total, segment: coordinates.length - 2 };
        const make = (source, target, geometry) => {
          const distance = lineLength(geometry);
          return { source, target, geometry: { type: 'LineString', coordinates: geometry }, distance_meters: distance, costs: Object.fromEntries(Object.entries(old.costs).map(([mode, time]) => [mode, time * distance / p.total])), directed: old.directed };
        };
        const left = { id: old.id, ...make(old.source, node.id, sliceLine(coordinates, first, p)) };
        const right = { id: randomUUID(), ...make(node.id, old.target, sliceLine(coordinates, p, last)) };
        const { id, ...leftData } = left;
        await trx('graph_edges').where({ id }).update(encode(leftData));
        await trx('graph_edges').insert(encode(right));
        edges = edges.filter(e => e.id !== old.id).concat(left, right);
      }
      return node;
    }
    const coordinates = data.geometry.coordinates.map(c => [...c]);
    const source = await junction(coordinates[0]), target = await junction(coordinates.at(-1));
    if (source.id === target.id) throw httpError(400, 'Draw a path between different positions.');
    coordinates[0] = [source.lng, source.lat]; coordinates[coordinates.length - 1] = [target.lng, target.lat];
    const distance = lineLength(coordinates), originalLength = lineLength(data.geometry.coordinates);
    if (!originalLength || !distance) throw httpError(400, 'The path must have a positive length.');
    const row = { id: randomUUID(), source: source.id, target: target.id, geometry: { type: 'LineString', coordinates },
      directed: data.directed, distance_meters: distance, costs: Object.fromEntries(Object.entries(data.costs).map(([mode, time]) => [mode, time * distance / originalLength])) };
    await trx('graph_edges').insert(encode(row));
    await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
    return row;
  });
}
