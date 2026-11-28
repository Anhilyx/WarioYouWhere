import test from 'node:test';
import assert from 'node:assert/strict';
import { GraphService } from '../src/services/graph-service.js';
import { LocalRoutingProvider } from '../src/services/routing-service.js';
import { HybridRoutingProvider } from '../src/services/hybrid-routing-provider.js';
import { haversine, lineLength } from '../src/algorithms/geo.js';
import { optimizeMeeting } from '../src/algorithms/meeting-optimizer.js';

const node = (id, lng, lat = 0, modes = ['walk'], kind = 'path') => ({ id, lng, lat, modes, kind, transition_seconds: 120 });
const edge = (id, source, target, coordinates, costs = { walk: 100 }, directed = false) => ({ id, source, target, costs, directed, distance_meters: lineLength(coordinates), geometry: { type: 'LineString', coordinates } });
function provider(nodes, edges) {
  const service = new GraphService({ read: async () => ({ nodes, edges, version: 1 }) });
  return { service, router: new LocalRoutingProvider(service, { accessWalkSpeed: 1 }) };
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} differs from ${expected}`);

test('two positions in the middle of an edge use its partial cost, including reverse travel', async () => {
  const { router } = provider([node('a', 0), node('b', .001)], [edge('ab', 'a', 'b', [[0,0],[.001,0]])]);
  for (const [start, end] of [[.0002,.0008],[.0008,.0002]]) {
    const route = await router.materialize(await router.estimate({ lat: 0, lng: start }, { lat: 0, lng: end }, 'walk'));
    near(route.duration_seconds, 60);
    const coordinates = route.segments[0].geometry.coordinates;
    assert.ok(haversine({ lng: coordinates[0][0], lat: coordinates[0][1] }, { lng: start, lat: 0 }) < .001);
    assert.ok(haversine({ lng: coordinates.at(-1)[0], lat: coordinates.at(-1)[1] }, { lng: end, lat: 0 }) < .001);
    assert.equal(route.segments[0].kind, 'network');
  }
});

test('one-way edges forbid backward shortcuts and use the cached detour', async () => {
  const nodes = [node('a',0),node('b',.001),node('c',.001,.001)];
  const ab = edge('ab','a','b',[[0,0],[.001,0]],{walk:100},true);
  const { router } = provider(nodes,[ab,edge('bc','b','c',[[.001,0],[.001,.001]],{walk:1000},true),edge('ca','c','a',[[.001,.001],[0,0]],{walk:1000},true)]);
  const route = await router.materialize(await router.estimate({lat:0,lng:.0008},{lat:0,lng:.0002},'walk'));
  near(route.duration_seconds,2040);
  const disconnected = provider(nodes,[ab]).router;
  assert.equal(await disconnected.estimate({lat:0,lng:.0008},{lat:0,lng:.0002},'walk'),null);
});

test('off-path access joins a curved polyline and contributes walking time without rebuilding matrices', async () => {
  const { service, router } = provider([node('a',0),node('b',.001)], [edge('curve','a','b',[[0,0],[.0005,.0003],[.001,0]])]);
  const start = {lng:.0005,lat:.0006}, destination = {lng:.001,lat:0};
  const route = await router.materialize(await router.estimate(start,destination,'walk'));
  const access = haversine(start,{lng:.0005,lat:.0003});
  near(route.duration_seconds,access + 50);
  assert.equal(route.segments[0].kind,'access');
  assert.equal(route.segments[0].mode,'walk');
  assert.deepEqual(route.segments[0].geometry.coordinates,[[.0005,.0006],[.0005,.0003]]);
  assert.deepEqual(route.segments[1].geometry.coordinates,[[.0005,.0003],[.001,0]]);
  for (let i=0;i<4;i++) await router.estimate({lng:.0005,lat:.0006+i*.00001},destination,'walk');
  assert.equal(service.buildCount,1);
});

test('group meeting connects free positions over 1 km from the nearest route', async () => {
  const nodes = [node('a', 0, 0, ['walk', 'car']), node('parking', .002, 0, ['walk', 'car'], 'parking')];
  const { service, router } = provider(nodes, [edge('road', 'a', 'parking', [[0, 0], [.002, 0]], { walk: 180, car: 25 })]);
  const place = { id: 'meeting', position: { lng: .002, lat: 0, node_id: 'parking' } };
  const participants = [
    { id: 'walk-user', nickname: 'Walker', position: { lng: .001, lat: .012 }, mode: 'walk' },
    { id: 'car-user', nickname: 'Driver', position: { lng: .001, lat: -.012 }, mode: 'car' },
  ];
  const result = await optimizeMeeting(participants, [place], (participant, candidate) => router.estimate(participant.position, candidate.position, participant.mode));
  assert.equal(result.participants.length, 2);
  for (const participant of result.participants) {
    const route = await router.materialize(participant.plan);
    assert.equal(route.segments[0].kind, 'access');
    assert.ok(route.segments[0].distance_meters > 1000);
  }
  assert.ok(result.participants.some(p => p.plan.startPartial?.mode === 'car'));
  assert.equal(service.buildCount, 1);
});

test('access to a driving road is walked, then partial driving, parking, and walking use separate costs', async () => {
  const nodes=[node('home',0,0,['car']),node('parking',.001,0,['car','walk'],'parking'),node('door',.002)];
  const {router}=provider(nodes,[edge('road','home','parking',[[0,0],[.001,0]],{car:10},true),edge('path','parking','door',[[.001,0],[.002,0]],{walk:60})]);
  const start={lng:.0005,lat:.0002};
  const route=await router.materialize(await router.estimate(start,{lng:.002,lat:0},'car'));
  near(route.duration_seconds,haversine(start,{lng:.0005,lat:0})+5+120+60);
  assert.deepEqual(route.segments.map(s=>s.mode),['walk','car','transition','walk']);
});

test('hybrid routing uses external roads to parking and an editable local campus path afterward', async () => {
  const nodes=[node('parking',0,0,['walk','car'],'parking'),node('door',.001)];
  const service=new GraphService({read:async()=>({version:1,nodes,edges:[edge('campus','parking','door',[[0,0],[.001,0]],{walk:60})]})});
  const campus={boundary:{type:'Polygon',coordinates:[[[-.0001,-.0001],[.002,-.0001],[.002,.001],[-.0001,.001],[-.0001,-.0001]]]}};
  const calls=[];
  const external={async leg(start,end,mode){calls.push({start,end,mode});return {duration_seconds:300,distance_meters:1000,segments:[{mode,kind:'network',duration_seconds:300,distance_meters:1000,geometry:{type:'LineString',coordinates:[[start.lng,start.lat],[end.lng,end.lat]]}}]};}};
  const router=new HybridRoutingProvider(service,{}, {snapshot:async()=>({campuses:[campus]})},external);
  const route=await router.materialize(await router.estimate({lat:0,lng:-.01},{lat:0,lng:.001},'car'));
  assert.equal(route.duration_seconds,480);
  assert.deepEqual(route.segments.map(s=>s.mode),['car','transition','walk']);
  assert.equal(calls[0].mode,'car');
  assert.equal(calls[0].end.id,'parking');
  const inside=await router.materialize(await router.estimate({lat:0,lng:.0005},{lat:0,lng:.001},'walk'));
  near(inside.duration_seconds,30);
  assert.equal(calls.length,1);
});

test('hybrid meeting connects a Belfort participant to an on-campus participant through real-road provider abstraction', async () => {
  const nodes = [
    { ...node('campus-parking', 6.803, 47.496, ['walk', 'car'], 'parking'), transition_seconds: 120 },
    node('meeting-room', 6.804, 47.495),
  ];
  const graph = new GraphService({ read: async () => ({ version: 1, nodes, edges: [edge('campus-path', 'campus-parking', 'meeting-room', [[6.803,47.496],[6.804,47.495]], { walk: 120 })] }) });
  const campus = { boundary: { type: 'Polygon', coordinates: [[[6.801,47.494],[6.806,47.494],[6.806,47.497],[6.801,47.497],[6.801,47.494]]] } };
  const externalCalls = [];
  const external = { async leg(start, end, mode) {
    externalCalls.push({ start, end, mode });
    return { duration_seconds: 900, distance_meters: 12000, segments: [{ mode, kind: 'network', duration_seconds: 900, distance_meters: 12000, geometry: { type: 'LineString', coordinates: [[start.lng,start.lat],[end.lng,end.lat]] } }] };
  } };
  const router = new HybridRoutingProvider(graph, { accessWalkSpeed: 1.35, offlineAccessMaxMeters: 5000, hybridGatewayLimit: 4 }, { snapshot: async () => ({ campuses: [campus] }) }, external);
  const place = { id: 'meeting', position: { lng: 6.804, lat: 47.495 } };
  const participants = [
    { id: 'belfort', nickname: 'Belfort user', position: { lat: 47.64, lng: 6.86 }, mode: 'car' },
    { id: 'campus', nickname: 'Campus user', position: { lat: 47.4955, lng: 6.8035 }, mode: 'walk' },
  ];
  const result = await optimizeMeeting(participants, [place], (participant, candidate) => router.estimate(participant.position, candidate.position, participant.mode));
  assert.equal(result.participants.length, 2);
  const remotePlan = result.participants[0].plan;
  assert.equal(remotePlan.provider, 'hybrid');
  assert.equal(externalCalls.length, 1);
  assert.equal(externalCalls[0].start.lat, 47.64);
  const route = await router.materialize(remotePlan);
  assert.deepEqual(route.segments.map(segment => segment.mode), ['car', 'transition', 'walk']);
  assert.ok(route.segments.some(segment => segment.edge_ids?.includes('campus-path')));
});
