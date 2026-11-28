import { haversine } from '../../src/algorithms/geo.js';
export async function seed(db) {
  if (await db('campuses').first()) { console.log('Existing data preserved: demo data was not inserted again.'); return; }
  await db.transaction(async trx => {
    await trx('campuses').insert({ id: 'demo-campus', name: 'WarioYouWhere Demo Campus (fictional)', description: 'Fictional teaching dataset. The buildings and paths do not represent a real campus.', is_demo: true, boundary: null });
    const nodes = [
      ['road-west', 'West starting point', 48.8400, 2.3420, 'road', ['car', 'walk']],
      ['road-junction', 'Junction', 48.8400, 2.3440, 'road', ['car', 'walk']],
      ['parking-west', 'West parking', 48.8400, 2.3450, 'parking', ['car', 'walk']],
      ['road-east', 'East starting point', 48.8400, 2.3500, 'road', ['car', 'walk']],
      ['parking-east', 'East parking', 48.8400, 2.3480, 'parking', ['car', 'walk']],
      ['gate-west', 'West gate', 48.8405, 2.3450, 'path', ['walk']],
      ['square', 'Central plaza', 48.8410, 2.3465, 'path', ['walk']],
      ['gate-east', 'East gate', 48.8405, 2.3480, 'path', ['walk']],
      ['a-main', 'Atlas — south entrance', 48.8416, 2.3455, 'entrance', ['walk']],
      ['a-side', 'Atlas — east entrance', 48.8419, 2.3461, 'entrance', ['walk']],
      ['b-main', 'Boreal — south entrance', 48.8416, 2.3473, 'entrance', ['walk']],
      ['b-side', 'Boreal — east entrance', 48.8419, 2.3479, 'entrance', ['walk']],
      ['cafe', 'Cafeteria', 48.8410, 2.3476, 'path', ['walk']],
      ['garden', 'Garden', 48.8424, 2.3465, 'path', ['walk']],
    ];
    await trx('graph_nodes').insert(nodes.map(([id, name, lat, lng, kind, modes]) => ({ id, name, lat, lng, kind, modes: JSON.stringify(modes), transition_seconds: 120 })));
    const byId = Object.fromEntries(nodes.map(([id, , lat, lng]) => [id, { lat, lng }]));
    const links = [
      ['road-west', 'road-junction', ['car','walk'], false], ['road-junction', 'parking-west', ['car','walk'], false],
      ['road-junction', 'parking-east', ['car','walk'], true], ['parking-east', 'road-east', ['car','walk'], false],
      ['parking-west', 'gate-west', ['walk'], false], ['gate-west', 'square', ['walk'], false],
      ['parking-east', 'gate-east', ['walk'], false], ['gate-east', 'square', ['walk'], false],
      ['square', 'a-main', ['walk'], false], ['square', 'a-side', ['walk'], false],
      ['square', 'b-main', ['walk'], false], ['b-main', 'b-side', ['walk'], false],
      ['gate-east', 'cafe', ['walk'], false], ['cafe', 'square', ['walk'], false],
      ['a-side', 'garden', ['walk'], false], ['garden', 'b-side', ['walk'], false],
    ];
    await trx('graph_edges').insert(links.map(([source, target, modes, directed], index) => {
      const a = byId[source], b = byId[target], distance = haversine(a, b);
      return { id: `edge-${index}`, source, target, distance_meters: distance, costs: JSON.stringify(Object.fromEntries(modes.map(m => [m, distance / (m === 'walk' ? 1.35 : 8.33)]))), geometry: JSON.stringify({ type: 'LineString', coordinates: [[a.lng, a.lat], [b.lng, b.lat]] }), directed };
    }));
    const polygon = (lng, lat) => ({ type: 'Polygon', coordinates: [[[lng, lat], [lng + .0006, lat], [lng + .0006, lat + .0005], [lng, lat + .0005], [lng, lat]]] });
    await trx('buildings').insert([
      { id: 'atlas', campus_id: 'demo-campus', name: 'Atlas', description: 'Fictional teaching building', geometry: JSON.stringify(polygon(2.3455, 48.8416)) },
      { id: 'boreal', campus_id: 'demo-campus', name: 'Boreal', description: 'Fictional library', geometry: JSON.stringify(polygon(2.3473, 48.8416)) },
    ]);
    await trx('building_entrances').insert([
      ['atlas-main', 'atlas', 'South entrance', 'a-main'], ['atlas-side', 'atlas', 'East entrance', 'a-side'],
      ['boreal-main', 'boreal', 'South entrance', 'b-main'], ['boreal-side', 'boreal', 'East entrance', 'b-side'],
    ].map(([id, building_id, name, node_id]) => ({ id, building_id, name, description: 'Fictional entrance', node_id, ...byId[node_id] })));
    await trx('floors').insert([{ id: 'atlas-0', building_id: 'atlas', level: 0, name: 'Ground floor' }, { id: 'atlas-2', building_id: 'atlas', level: 2, name: 'Second floor' }, { id: 'boreal-0', building_id: 'boreal', level: 0, name: 'Ground floor' }]);
    await trx('rooms').insert([{ id: 'a204', floor_id: 'atlas-2', name: 'A204', description: 'Study room', is_meeting_place: true }, { id: 'a001', floor_id: 'atlas-0', name: 'A001', description: 'Classroom', is_meeting_place: false }, { id: 'library', floor_id: 'boreal-0', name: 'Library', description: 'Reading area', is_meeting_place: true }]);
    await trx('indoor_directions').insert([
      { id: 'indoor-1', entrance_id: 'atlas-main', room_id: 'a204', duration_seconds: 240, instructions: 'Enter from the south. Cross the lobby to the stairs on the left. Go up to the second floor. Turn right and continue to room A204.' },
      { id: 'indoor-2', entrance_id: 'atlas-side', room_id: 'a204', duration_seconds: 90, instructions: 'Enter from the east. Take the stairs ahead to the second floor. Room A204 is on the left.' },
      { id: 'indoor-3', entrance_id: 'boreal-main', room_id: 'library', duration_seconds: 60, instructions: 'Enter from the south. Walk straight through the lobby. The library is at the far end on the right.' },
      { id: 'indoor-4', entrance_id: 'boreal-side', room_id: 'library', duration_seconds: 180, instructions: 'Enter from the east. Follow the corridor to the main lobby. Turn left toward the library.' },
    ]);
    await trx('points_of_interest').insert([
      { id: 'poi-square', name: 'Central plaza', description: 'Fictional outdoor meeting place', category: 'meeting', ...byId.square, node_id: 'square', room_id: null, entrance_id: null, is_meeting_place: true },
      { id: 'poi-cafe', name: 'Cafeteria', description: 'Fictional place', category: 'cafe', ...byId.cafe, node_id: 'cafe', room_id: null, entrance_id: null, is_meeting_place: true },
      { id: 'poi-parking-w', name: 'West parking', description: 'Fictional driving-to-walking transition', category: 'parking', ...byId['parking-west'], node_id: 'parking-west', room_id: null, entrance_id: null, is_meeting_place: true },
      { id: 'poi-parking-e', name: 'East parking', description: 'Fictional driving-to-walking transition', category: 'parking', ...byId['parking-east'], node_id: 'parking-east', room_id: null, entrance_id: null, is_meeting_place: false },
      { id: 'poi-a204', name: 'Room A204', description: 'Fictional room on the second floor', category: 'room', lat: null, lng: null, node_id: null, room_id: 'a204', entrance_id: null, is_meeting_place: true },
      { id: 'poi-library', name: 'Boreal Library', description: 'Fictional library', category: 'library', lat: null, lng: null, node_id: null, room_id: 'library', entrance_id: null, is_meeting_place: true },
    ]);
    await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
  });
}
