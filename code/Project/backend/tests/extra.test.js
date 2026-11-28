import test from 'node:test';
import assert from 'node:assert/strict';
import knex from 'knex';
import { createServer } from 'node:http';
import { up } from '../migrations/001_initial.js';
import { up as indexes } from '../migrations/002_foreign_key_indexes.js';
import { PresenceService } from '../src/services/presence-service.js';
import { ValhallaRoutingProvider } from '../src/services/routing-service.js';
import { GraphService } from '../src/services/graph-service.js';
test('older tabs do not overwrite newer positions with their heartbeats',()=>{
  const presence=new PresenceService();presence.connect({id:'u'},'s1');presence.connect({id:'u'},'s2');
  presence.updatePosition('u',{lat:1,lng:1,source:'manual',timestamp:100});presence.updatePosition('u',{lat:2,lng:2,source:'manual',timestamp:200});presence.heartbeat('u');
  presence.updatePosition('u',{lat:1,lng:1,source:'manual',timestamp:100});assert.equal(presence.get('u').position.lat,2);
});
test('migrations also compile for MySQL without SQLite-specific syntax',async()=>{
  const compiler=knex({client:'mysql2'});const statements=[];
  const adapter=table=>({insert:data=>{statements.push(...compiler(table).insert(data).toSQL().sql.split('\n'));}});
  adapter.client=compiler.client;
  adapter.schema={createTable:(table,callback)=>{statements.push(...compiler.schema.createTable(table,callback).toSQL().map(s=>s.sql));},alterTable:(table,callback)=>{statements.push(...compiler.schema.alterTable(table,callback).toSQL().map(s=>s.sql));}};
  await up(adapter);await indexes(adapter);assert.ok(statements.some(s=>s.includes('create table `user_sessions`')));assert.ok(statements.some(s=>s.includes('foreign key (`target`)')));assert.ok(statements.every(s=>!s.includes('PRAGMA') && !s.includes('AUTOINCREMENT')));await compiler.destroy();
});
test('graph mutations are serialized even after a failed mutation',async()=>{
  const graph=new GraphService({});const order=[];
  const first=graph.withMutation(async()=>{order.push('first');await new Promise(r=>setTimeout(r,20));order.push('first-end');throw new Error('invalid');});
  const second=graph.withMutation(async()=>{order.push('second');return 42;});
  await assert.rejects(first);assert.equal(await second,42);assert.deepEqual(order,['first','first-end','second']);
});
function encodePolyline(coordinates) {
  let lastLat=0,lastLng=0,encoded='';
  const encode=n=>{let v=n<0?~(n<<1):n<<1;while(v>=32){encoded+=String.fromCharCode((32|(v&31))+63);v>>=5;}encoded+=String.fromCharCode(v+63);};
  for(const [lng,lat] of coordinates){const a=Math.round(lat*1e6),b=Math.round(lng*1e6);encode(a-lastLat);encode(b-lastLng);lastLat=a;lastLng=b;}
  return encoded;
}
test('Valhalla contract: HTTP calls to a test server, costs, modes, parking, and polyline6',async t=>{
  const calls=[], clientIds=[];
  // A controlled contract fixture, never used by the running application.
  const server=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;const data=JSON.parse(body);calls.push(data);clientIds.push(req.headers['x-client-id']);
    const time=data.costing==='auto'?(data.locations[1].lon===.001?10:100):(data.locations[0].lon===.001?1000:10);
    const shape=encodePolyline(data.locations.map(p=>[p.lon,p.lat]));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({trip:{summary:{time,length:1},legs:[{summary:{time,length:1},shape,maneuvers:[{instruction:'Follow the allowed road.'}]}]}}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
  const provider=new ValhallaRoutingProvider({get:async()=>({nodes:[{id:'p1',name:'P1',kind:'parking',modes:['walk','car'],lat:0,lng:.001,transition_seconds:120},{id:'p2',name:'P2',kind:'parking',modes:['walk','car'],lat:0,lng:.002,transition_seconds:120}]})},{valhallaUrl:`http://127.0.0.1:${server.address().port}`,routingTimeout:1000});
  const plan=await provider.estimate({lat:0,lng:0},{lat:0,lng:.003},'car');assert.equal(plan.duration_seconds,230);assert.match(plan.segments[1].instruction,/P2/);assert.deepEqual(plan.segments.map(s=>s.mode),['car','transition','walk']);
  assert.deepEqual(plan.segments[0].geometry.coordinates,[[0,0],[.002,0]]);assert.deepEqual(calls.map(c=>c.costing),['auto','pedestrian','auto','pedestrian']);assert.ok(calls.every(c=>c.units==='kilometers'));assert.ok(clientIds.every(id=>id==='WarioYouWhere'));
  const walk=await provider.estimate({lat:0,lng:.002},{lat:0,lng:.003},'walk');assert.equal(walk.duration_seconds,10);assert.equal(walk.segments[0].instructions[0],'Follow the allowed road.');
});
test('unavailable Valhalla returns an explicit error instead of a fictional route',async()=>{
  const provider=new ValhallaRoutingProvider({}, {valhallaUrl:'http://127.0.0.1:1',routingTimeout:100});await assert.rejects(()=>provider.estimate({lat:0,lng:0},{lat:1,lng:1},'walk'),{status:503});
});
