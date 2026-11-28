import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { haversine, lineLength, projectOnLine } from '../src/algorithms/geo.js';

// Imports the documented OSM map XML format, not arbitrary XML documents.
export function parseOsm(xml) {
  const decode = text => text.replace(/&(amp|quot|apos|lt|gt);/g, (_, name) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[name]).replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code[0] === 'x' ? parseInt(code.slice(1), 16) : Number(code)));
  const attrs = text => Object.fromEntries([...text.matchAll(/([\w:]+)="([^"]*)"/g)].map(m => [m[1], decode(m[2])]));
  return [...xml.matchAll(/<(node|way)\b([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/\1>)/g)].map(m => {
    const a = attrs(m[2]), body = m[3] || '';
    return { type: m[1], id: a.id, lat: Number(a.lat), lng: Number(a.lon),
      refs: [...body.matchAll(/<nd\b([^>]*)\/>/g)].map(n => attrs(n[1]).ref),
      tags: Object.fromEntries([...body.matchAll(/<tag\b([^>]*)\/>/g)].map(t => { const v = attrs(t[1]); return [v.k, v.v]; })) };
  });
}

export function allowedModes(tags) {
  const restricted = ['no', 'private'].includes(tags.access);
  const walkingRoads = ['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'service', 'footway', 'path', 'pedestrian', 'steps', 'track', 'cycleway'];
  const drivingRoads = ['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary', 'service', 'track', 'trunk', 'motorway', 'tertiary_link', 'secondary_link', 'primary_link', 'trunk_link', 'motorway_link'];
  const walk = !['no', 'private'].includes(tags.foot) && (!restricted || ['yes', 'designated', 'permissive'].includes(tags.foot)) && (walkingRoads.includes(tags.highway) || ['yes', 'designated'].includes(tags.foot));
  const car = drivingRoads.includes(tags.highway) && !['no', 'private', 'agricultural', 'forestry'].includes(tags.motor_vehicle || tags.vehicle) && !restricted;
  return [walk && 'walk', car && 'car'].filter(Boolean);
}

function inside(point, ring) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point.lat) !== (b[1] > point.lat) && point.lng < (b[0] - a[0]) * (point.lat - a[1]) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}

export function buildCampusDataset(elements) {
  const rawNodes = new Map(elements.filter(e => e.type === 'node').map(n => [n.id, n]));
  const ways = elements.filter(e => e.type === 'way' && e.tags.highway && allowedModes(e.tags).length);
  const uses = new Map();
  for (const w of ways) for (const id of new Set(w.refs)) uses.set(id, (uses.get(id) || 0) + 1);
  const nodeMap = new Map(), edges = [];
  for (const way of ways) {
    if (way.refs.some(id => !rawNodes.has(id))) throw new Error('OSM download is missing referenced nodes.');
    const modes = allowedModes(way.tags);
    let first = 0;
    for (let i = 1; i < way.refs.length; i++) {
      if (i !== way.refs.length - 1 && uses.get(way.refs[i]) < 2) continue;
      const ids = way.refs.slice(first, i + 1);
      const coordinates = ids.map(id => { const n = rawNodes.get(id); return [n.lng, n.lat]; });
      const distance = lineLength(coordinates);
      if (distance > 0 && ids[0] !== ids.at(-1)) {
        for (const id of [ids[0], ids.at(-1)]) {
          const n = rawNodes.get(id);
          const node = nodeMap.get(id) || { id: 'osm-' + id, name: 'Junction ' + id, lat: n.lat, lng: n.lng, kind: 'path', modes: [], transition_seconds: 120 };
          node.modes = [...new Set([...node.modes, ...modes])];
          if (node.modes.includes('car')) node.kind = 'road';
          nodeMap.set(id, node);
        }
        const add = (mode, directed, reverse) => edges.push({
          id: 'osm-' + way.id + '-' + first + '-' + mode,
          source: 'osm-' + (reverse ? ids.at(-1) : ids[0]), target: 'osm-' + (reverse ? ids[0] : ids.at(-1)),
          distance_meters: distance, costs: { [mode]: distance / (mode === 'walk' ? way.tags.highway === 'steps' ? 1 : 1.35 : Math.min(50, Number.parseFloat(way.tags.maxspeed) || 30) / 3.6) },
          geometry: { type: 'LineString', coordinates: reverse ? [...coordinates].reverse() : coordinates }, directed
        });
        for (const mode of modes) {
          const oneway = mode === 'car' ? ['yes', '1', '-1'].includes(way.tags.oneway) || way.tags.junction === 'roundabout' : ['yes', '1', '-1'].includes(way.tags['oneway:foot']);
          add(mode, oneway, (mode === 'car' ? way.tags.oneway : way.tags['oneway:foot']) === '-1');
        }
      }
      first = i;
    }
  }
  // Keep the largest connected pedestrian component; isolated mapped fragments
  // are not joined by invented roads. Their real connections can be edited later.
  const neighbors = new Map();
  for (const e of edges.filter(e => e.costs.walk !== undefined)) {
    for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) { if (!neighbors.has(a)) neighbors.set(a, []); neighbors.get(a).push(b); }
  }
  const visited = new Set(); let largest = [];
  for (const id of neighbors.keys()) {
    if (visited.has(id)) continue;
    const component = [id]; visited.add(id);
    for (let i = 0; i < component.length; i++) for (const next of neighbors.get(component[i]) || []) if (!visited.has(next)) { visited.add(next); component.push(next); }
    if (component.length > largest.length) largest = component;
  }
  const keep = new Set(largest);
  const graphEdges = edges.filter(e => keep.has(e.source) && keep.has(e.target));
  const graphNodes = [...nodeMap.values()].filter(n => keep.has(n.id));
  const names = {
    '155113747': 'UFR STGI — Building A', '155113787': 'UFR STGI — Building B', '32428347': 'UFR STGI — Building C',
    '32428348': 'STGI — Lecture Theatre B', '155113726': 'STGI — François Vion-Delphin Lecture Theatre',
    '155113756': 'STGI — LEA Office', '304083388': 'University Library', '155028296': 'Portes du Jura University Restaurant'
  };
  const buildings = [], entrances = [], points = [];
  for (const [id, name] of Object.entries(names)) {
    const w = elements.find(e => e.type === 'way' && e.id === id);
    if (!w) continue;
    const ring = w.refs.map(ref => { const n = rawNodes.get(ref); return [n.lng, n.lat]; });
    buildings.push({ id: 'umlp-' + id, campus_id: 'umlp-montbeliard', name, description: 'OpenStreetMap building footprint.', geometry: { type: 'Polygon', coordinates: [ring] } });
    let access = null;
    for (const coordinate of ring) for (const edge of graphEdges.filter(e => e.costs.walk !== undefined)) {
      const p = projectOnLine({ lng: coordinate[0], lat: coordinate[1] }, edge.geometry.coordinates);
      if (!access || p.distance < access.distance) access = p;
    }
    // This is an outdoor meeting point on a mapped path, not an invented doorway.
    points.push({ id: 'umlp-place-' + id, name, description: 'Outdoor meeting point beside the building.', category: id === '304083388' ? 'library' : id === '155028296' ? 'cafe' : 'meeting', lat: access.coordinate[1], lng: access.coordinate[0], node_id: null, room_id: null, entrance_id: null, is_meeting_place: true });
    const surveyed = w.refs.map(ref => rawNodes.get(ref)).filter(n => ['yes', 'main'].includes(n.tags.entrance));
    for (const n of surveyed) entrances.push({ id: 'umlp-entrance-' + n.id, building_id: 'umlp-' + id, name: name + ' entrance', lat: n.lat, lng: n.lng, description: 'Entrance mapped in OpenStreetMap.', node_id: null });
  }
  let parkingIndex = 0;
  for (const w of elements.filter(e => e.type === 'way' && e.tags.amenity === 'parking' && !['private', 'no'].includes(e.tags.access))) {
    const ring = w.refs.map(id => rawNodes.get(id)).filter(Boolean).map(n => [n.lng, n.lat]);
    if (ring.length < 4) continue;
    const available = graphNodes.filter(n => n.modes.includes('car') && n.modes.includes('walk') && inside(n, ring));
    if (!available.length) continue;
    const n = available[0]; n.kind = 'parking'; n.name = 'Campus parking ' + (++parkingIndex);
    points.push({ id: 'umlp-parking-' + w.id, name: n.name, description: 'OpenStreetMap parking access.', category: 'parking', lat: n.lat, lng: n.lng, node_id: n.id, room_id: null, entrance_id: null, is_meeting_place: false });
  }
  return {
    metadata: { source: 'OpenStreetMap contributors', license: 'ODbL-1.0', source_url: 'https://api.openstreetmap.org/api/0.6/map?bbox=6.795,47.490,6.805,47.497', campus_plan: 'https://stgi.umlp.fr/plan-des-campus/', retrieved_at: new Date().toISOString(), coverage: [6.795, 47.490, 6.805, 47.497] },
    campus: { id: 'umlp-montbeliard', name: 'UMLP · UFR STGI Montbéliard', description: 'Portes du Jura campus. OpenStreetMap geographic data; campus display bounds are approximate.', is_demo: true, boundary: { type: 'Polygon', coordinates: [[[6.801,47.494],[6.8056,47.494],[6.8056,47.4968],[6.801,47.4968],[6.801,47.494]]] } },
    nodes: graphNodes, edges: graphEdges, buildings, entrances, points
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv[2], output = process.argv[3];
  if (!input || !output) throw new Error('Usage: node scripts/import-osm-campus.js input.osm output.json');
  const dataset = buildCampusDataset(parseOsm(await fs.readFile(input, 'utf8')));
  await fs.writeFile(output, JSON.stringify(dataset, null, 2) + '\n');
  console.log(`Imported ${dataset.nodes.length} nodes, ${dataset.edges.length} edges, ${dataset.buildings.length} buildings, and ${dataset.points.length} places.`);
}
