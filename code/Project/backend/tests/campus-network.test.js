import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { fixture, identity } from './helpers.js';
import { createDatabase } from '../src/config/database.js';
import { createApplication } from '../src/app.js';
import { installMontbeliardCampus, montbeliardDataset } from '../src/services/campus-dataset.js';
import { allowedModes, parseOsm } from '../scripts/import-osm-campus.js';
import { lineLength } from '../src/algorithms/geo.js';
import { seed as seedSynthetic } from './fixtures/synthetic-campus.js';

test('OSM import retains self-closing nodes, access permissions, and foot-only paths', () => {
  const data = parseOsm('<osm><node id="1" lat="1" lon="2"/><node id="2" lat="3" lon="4"/><node id="3" lat="5" lon="6"><tag k="entrance" v="main"/></node><way id="4"><nd ref="1"/><nd ref="2"/><tag k="highway" v="footway"/></way></osm>');
  assert.equal(data.length,4);
  assert.equal(data[2].tags.entrance,'main');
  assert.deepEqual(allowedModes({highway:'footway'}),['walk']);
  assert.deepEqual(allowedModes({highway:'service',access:'private'}),[]);
  assert.deepEqual(allowedModes({highway:'service',access:'private',foot:'yes'}),['walk']);
  assert.deepEqual(allowedModes({highway:'motorway'}),['car']);
});

test('real STGI dataset installs once and routes from a free position using OSM roads and parking', async t => {
  const db=createDatabase({client:'better-sqlite3',filename:':memory:'});
  await db.migrate.latest();await db.seed.run();
  const app=await createApplication(db);t.after(async()=>{await app.close();await db.destroy();});
  assert.equal((await db('buildings')).length,2);
  assert.equal((await db('building_entrances')).length,4);
  assert.equal((await app.services.catalogRepository.snapshot()).building_entrances.length,0);
  assert.deepEqual((await db('rooms').orderBy('name')).map(room=>room.name),['A1','B1','B2','B3']);
  assert.equal((await db('graph_nodes')).length,montbeliardDataset.nodes.length);
  assert.equal(await installMontbeliardCampus(db),false);
  const parking=montbeliardDataset.nodes.find(n=>n.kind==='parking');
  const point=montbeliardDataset.points.find(p=>p.id==='campus-place-a1');
  const route=await app.services.routing.calculate({mode:'car',position:{lat:parking.lat+.0003,lng:parking.lng}},point);
  assert.ok(route.segments.some(s=>s.kind==='access'));
  assert.ok(route.segments.some(s=>s.mode==='transition'));
  assert.ok(route.duration_seconds>120);
  assert.equal(app.services.graph.buildCount,1);
  const between=(await app.services.graph.get()).matrix.reconstruct('campus-access-a-west:walk','campus-access-b-west:walk');
  assert.deepEqual(between.edges.map(edge=>edge.edge_id),['campus-access-a-west-walk','osm-1334493531-2-walk','osm-1241942424-2-walk','campus-access-b-west-walk']);
  const routeToB=await app.services.routing.calculate({mode:'walk',position:{lat:47.49521116536734,lng:6.804158874084498}},montbeliardDataset.points.find(p=>p.id==='campus-place-b2'));
  assert.equal(routeToB.building.id,'umlp-155113787');
  assert.equal(routeToB.indoor.room_name,'B2');
  assert.equal(routeToB.destination.lat, (await db('buildings').where({ id: 'umlp-155113787' }).first()).lat);
  assert.ok(routeToB.segments.some(segment=>segment.edge_ids?.some(id=>id?.startsWith('osm-'))));
});

test('new buildings use map marker coordinates without creating entrance records', async t => {
  const f=await fixture(t), {cookie}=await identity(f.url);
  const marker={lat:48.842,lng:2.349};
  const created=await request(f.app).post('/api/buildings').set('Cookie',cookie).send({campus_id:'demo-campus',name:'New building',description:'',...marker}).expect(201);
  assert.equal(created.body.lat,marker.lat);
  assert.equal(created.body.lng,marker.lng);
  assert.equal(created.body.geometry,undefined);
  assert.equal((await f.db('building_entrances').where({building_id:created.body.id})).length,0);
  await request(f.app).post('/api/entrances').set('Cookie',cookie).send({building_id:created.body.id,name:'Unused access',description:'',...marker}).expect(404);
});

test('Montbeliard scope excludes legacy Paris buildings, places, and graph without deleting profiles or source data', async t => {
  const db=createDatabase({client:'better-sqlite3',filename:':memory:'});
  await db.migrate.latest(); await seedSynthetic(db); await installMontbeliardCampus(db);
  const application=await createApplication(db);
  t.after(async()=>{await application.close();await db.destroy();});
  const catalog=await application.services.catalogRepository.snapshot();
  assert.equal(catalog.buildings.length,2);
  assert.ok(catalog.points_of_interest.every(p=>p.lat==null||(p.lat>=47.46&&p.lat<=47.55)));
  assert.ok(!catalog.campuses.some(c=>c.id==='demo-campus'));
  const graph=await application.services.graph.publicGraph();
  assert.equal(graph.nodes.length,montbeliardDataset.nodes.length);
  assert.ok(await db('campuses').where({id:'demo-campus'}).first());
  await db('meetings').insert({id:'old-paris-meeting',point_id:'poi-square',place_name:'Paris demo',meeting_at:Date.now(),created_at:Date.now(),active:true,graph_version:1});
  assert.equal(await application.services.meetings.current(),null);
  assert.equal(await application.services.meetings.get('old-paris-meeting'),null);
  const profile=await request(application.app).get('/api/me').expect(200);
  await request(application.app).post('/api/points').set('Cookie',profile.headers['set-cookie']).send({name:'Paris',description:'',category:'other',lat:48.84,lng:2.35,is_meeting_place:false}).expect(400);
  assert.equal((await db('users')).length,1);
});

test('routes support walking, driving, and both while rejecting a detached endpoint atomically', async t => {
  const f=await fixture(t), {cookie}=await identity(f.url);
  const graph=await f.services.graph.get();
  const road=graph.edges.find(e=>e.costs.car&&e.costs.walk);
  const [a,b]=road.geometry.coordinates;
  for(const costs of [{walk:30},{car:12},{walk:30,car:12}]) {
    const coordinates=[[a[0]*.8+b[0]*.2,a[1]*.8+b[1]*.2],[(a[0]+b[0])/2,(a[1]+b[1])/2-.0002],[a[0]*.2+b[0]*.8,a[1]*.2+b[1]*.8]];
    const result=await request(f.app).post('/api/graph/connections').set('Cookie',cookie).send({geometry:{type:'LineString',coordinates},distance_meters:lineLength(coordinates),costs}).expect(201);
    assert.deepEqual(Object.keys(result.body.costs),Object.keys(costs));
  }
  const state=await f.services.graph.get();
  await request(f.app).post('/api/graph/connections').set('Cookie',cookie).send({geometry:{type:'LineString',coordinates:[a,[2.4,48.9]]},distance_meters:10000,costs:{car:600}}).expect(400);
  assert.equal((await f.services.graph.get()).version,state.version);
});

test('drawn paths split mid-edge junctions atomically and invalidate the graph once', async t => {
  const f=await fixture(t), {cookie}=await identity(f.url);
  const graph=await f.services.graph.get();
  const old=graph.edges.find(e=>e.id==='edge-5');
  const [a,b]=old.geometry.coordinates;
  const midpoint=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const geometry={type:'LineString',coordinates:[midpoint,[midpoint[0],midpoint[1]+.0002]]};
  const [lng,lat] = geometry.coordinates[1];
  await f.db('buildings').insert({id:'route-building',campus_id:'demo-campus',name:'Route destination',description:'',lat,lng,geometry:JSON.stringify({type:'Polygon',coordinates:[[[lng-.00005,lat-.00005],[lng+.00005,lat-.00005],[lng+.00005,lat+.00005],[lng-.00005,lat+.00005],[lng-.00005,lat-.00005]]]})});
  const builds=f.services.graph.buildCount;
  const response=await request(f.app).post('/api/graph/connections').set('Cookie',cookie).send({geometry,distance_meters:lineLength(geometry.coordinates),costs:{walk:25},directed:false}).expect(201);
  const after=await f.services.graph.get();
  assert.equal(after.version,graph.version+1);
  assert.equal(f.services.graph.buildCount,builds+1);
  assert.equal(after.nodes.length,graph.nodes.length+2);
  assert.equal(after.edges.length,graph.edges.length+2);
  assert.ok(after.edges.some(e=>e.source===old.source&&e.target===response.body.source));
  assert.ok(after.edges.some(e=>e.source===response.body.source&&e.target===old.target));
  assert.ok(Number.isFinite(after.matrix.cost(old.source+':walk',response.body.target+':walk')));
  await request(f.app).delete('/api/buildings/route-building').set('Cookie',cookie).expect(409);
  const moved={type:'Polygon',coordinates:[[[lng+.001,lat],[lng+.0012,lat],[lng+.0012,lat+.0002],[lng+.001,lat+.0002],[lng+.001,lat]]]};
  await request(f.app).patch('/api/buildings/route-building').set('Cookie',cookie).send({geometry:moved}).expect(400);
  assert.ok(await f.db('graph_edges').where({id:response.body.id}).first());
  const counts=[after.nodes.length,after.edges.length,after.version];
  await request(f.app).post('/api/graph/connections').set('Cookie',cookie).send({geometry:{type:'LineString',coordinates:[midpoint,midpoint]},distance_meters:1,costs:{walk:25}}).expect(400);
  const unchanged=await f.services.graph.get();
  assert.deepEqual([unchanged.nodes.length,unchanged.edges.length,unchanged.version],counts);
  await request(f.app).post('/api/graph/connections').set('Cookie',cookie).send({geometry:{type:'LineString',coordinates:[midpoint,[2.36,48.85]]},distance_meters:1000,costs:{walk:600}}).expect(400);
  assert.equal((await f.services.graph.get()).version,after.version);
  assert.equal((await f.db('building_entrances').where({building_id:'route-building'})).length,0);
});
