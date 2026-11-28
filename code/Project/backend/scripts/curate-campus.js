import fs from 'node:fs';
import { lineLength } from '../src/algorithms/geo.js';

const file = new URL('../datasets/umlp-montbeliard.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const keep = new Set(['umlp-155113747', 'umlp-155113787']);
data.buildings = data.buildings.filter(building => keep.has(building.id));
data.buildings.find(building => building.id === 'umlp-155113747').name = 'STGI Building A · Secretariat';
data.buildings.find(building => building.id === 'umlp-155113787').name = 'STGI Building B';
for (const building of data.buildings) building.description = 'Building footprint from OpenStreetMap. Entrance locations and interior layout require on-site verification.';

// Existing OSM footways include the A-to-B link (way 1241942424). These short
// walking connectors bridge the footprint boundary to that mapped footway.
const accesses = [
  ['a-west', 'umlp-155113747', 'West access', 6.804158874084498, 47.49521116536734, 'osm-12216319630'],
  ['a-north', 'umlp-155113747', 'North access', 6.804306, 47.495239, 'osm-12195451404'],
  ['b-west', 'umlp-155113787', 'West access', 6.804449, 47.495514, 'osm-12195451411'],
  ['b-north', 'umlp-155113787', 'North access', 6.804694, 47.495562, 'osm-12195451412'],
];
const originalNodes = new Map(data.nodes.filter(node => !node.id.startsWith('campus-access-')).map(node => [node.id, node]));
data.nodes = data.nodes.filter(node => !node.id.startsWith('campus-access-'));
data.edges = data.edges.filter(edge => !edge.id.startsWith('campus-access-'));
data.entrances = [];
for (const [suffix, buildingId, name, lng, lat, osmId] of accesses) {
  const nodeId = `campus-access-${suffix}`;
  const osm = originalNodes.get(osmId);
  if (!osm) throw new Error(`Missing mapped footway ${osmId}`);
  data.nodes.push({ id: nodeId, name: `${name} · ${buildingId.endsWith('747') ? 'A' : 'B'}`, lat, lng, kind: 'entrance', modes: ['walk'], transition_seconds: 0, building_id: buildingId });
  data.entrances.push({ id: `campus-entrance-${suffix}`, building_id: buildingId, name, description: 'Approximate exterior access on the mapped footprint; verify the actual doorway on site.', lat, lng, node_id: nodeId });
  const geometry = { type: 'LineString', coordinates: [[lng, lat], [osm.lng, osm.lat]] };
  const distance_meters = lineLength(geometry.coordinates);
  data.edges.push({ id: `campus-access-${suffix}-walk`, source: nodeId, target: osmId, distance_meters, costs: { walk: distance_meters / 1.35 }, geometry, directed: false });
}

// University schedules identify A1, B2 and B3. They do not publish an
// exhaustive room inventory, floor levels or indoor turns.
data.floors = [
  { id: 'campus-floor-a-unverified', building_id: 'umlp-155113747', level: 0, name: 'Level to verify' },
  { id: 'campus-floor-b-unverified', building_id: 'umlp-155113787', level: 0, name: 'Level to verify' },
  { id: 'campus-floor-b-2', building_id: 'umlp-155113787', level: 2, name: 'Second floor' },
];
data.rooms = [
  { id: 'campus-room-a1', floor_id: data.floors[0].id, name: 'A1', description: 'Room identified in official UFR STGI schedules; floor and corridor unverified.', is_meeting_place: true },
  { id: 'campus-room-b1', floor_id: data.floors[2].id, name: 'B1', description: 'Chrono-environnement chromatography laboratory, second floor. Access is restricted; contact the laboratory.', is_meeting_place: false },
  { id: 'campus-room-b2', floor_id: data.floors[1].id, name: 'B2', description: 'Room identified in official UFR STGI schedules; floor and corridor unverified.', is_meeting_place: true },
  { id: 'campus-room-b3', floor_id: data.floors[1].id, name: 'B3', description: 'Room identified in official UFR STGI schedules; floor and corridor unverified.', is_meeting_place: true },
];
data.directions = data.rooms.filter(room => room.is_meeting_place).flatMap(room => data.entrances.filter(entrance => entrance.building_id === (room.floor_id === data.floors[0].id ? data.floors[0].building_id : data.floors[1].building_id)).map(entrance => ({
  id: `campus-direction-${entrance.id.slice('campus-entrance-'.length)}-${room.name.toLowerCase()}`,
  entrance_id: entrance.id,
  room_id: room.id,
  duration_seconds: 120,
  instructions: `Enter via the ${entrance.name.toLowerCase()} and follow the building signs to room ${room.name}. Interior directions and the two-minute estimate are provisional; verify on site.`,
})));
data.points = data.points.filter(point => point.category === 'parking');
data.points.push(...data.rooms.filter(room => room.is_meeting_place).map(room => ({ id: `campus-place-${room.name.toLowerCase()}`, name: `Room ${room.name}`, description: 'Indoor meeting place; level and directions require on-site verification.', category: 'room', lat: null, lng: null, node_id: null, room_id: room.id, entrance_id: null, is_meeting_place: true })));
data.metadata.room_source_url = 'https://stgi.umlp.fr/wp-content/uploads/2025/06/STGI_Rentree-2025_reunions-rentree.pdf';
data.metadata.b1_source_url = 'https://chrono-environnement.univ-fcomte.fr/pea2t/ace/chromatographie/';
data.metadata.access_note = 'Access points are inferred from OSM footprints and footways, not surveyed doorways.';
fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Curated ${data.buildings.length} buildings, ${data.entrances.length} accesses, ${data.rooms.length} documented rooms and ${data.edges.length} network edges.`);
