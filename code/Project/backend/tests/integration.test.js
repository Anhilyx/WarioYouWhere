import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { io } from 'socket.io-client';
import { fixture, identity, poll, emit } from './helpers.js';
test('persistent opaque HttpOnly session recognized by a new server instance',async t=>{
  const {app,services,db}=await fixture(t);const agent=request.agent(app);
  const first=await agent.get('/api/me').expect(200);const cookie=first.headers['set-cookie'][0];assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Lax/);assert.match(cookie,/Max-Age=315360000/);assert.ok(!cookie.includes(first.body.id));
  const second=await agent.get('/api/me').expect(200);assert.equal(first.body.id,second.body.id);
  await agent.patch('/api/me').send({nickname:'Camille'}).expect(200);
  const restored=await services.sessions.find(cookie);assert.equal(restored.user.nickname,'Camille');
  const {SessionService}=await import('../src/services/session-service.js');const newService=new SessionService(db,services.config);assert.equal((await newService.find(cookie)).user.id,first.body.id);
  assert.equal((await db('user_sessions').first()).token_hash.length,64);assert.notEqual((await db('user_sessions').first()).token_hash,cookie.split('=')[1].split(';')[0]);
  const third=await request(app).get('/api/me').expect(200);assert.notEqual(third.body.id,first.body.id);await request(app).get('/api/points').expect(401);
});
test('presence: deduplicated tabs, final disconnection, and return with the same identity',async t=>{
  const f=await fixture(t);const {user,cookie}=await identity(f.url);const a=await f.connect(cookie),b=await f.connect(cookie);
  await poll(()=>f.services.presence.get(user.id)?.tabs===2);assert.equal(f.services.presence.online().length,1);
  a.disconnect();await poll(()=>f.services.presence.get(user.id)?.tabs===1);b.disconnect();await poll(()=>f.services.presence.online().length===0);
  const c=await f.connect(cookie);assert.equal(f.services.presence.get(user.id).id,user.id);assert.equal(f.services.presence.get(user.id).position,null);c.disconnect();
});
test('unexpected transport interruption followed by Socket.IO reconnection',async t=>{
  const f=await fixture(t);const {cookie,user}=await identity(f.url);
  const socket=io(f.url,{extraHeaders:{Cookie:cookie,Origin:'http://localhost:8080'},transports:['websocket'],reconnectionDelay:500,reconnectionDelayMax:500});t.after(()=>socket.disconnect());
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});const oldId=socket.id;
  const reconnected=new Promise(resolve=>socket.once('connect',resolve));socket.io.engine.close();await reconnected;
  assert.notEqual(socket.id,oldId);await poll(()=>f.services.presence.get(user.id)?.tabs===1);assert.equal(f.services.presence.online().length,1);
});
test('sockets reject missing sessions, third-party origins, and invalid positions',async t=>{
  const f=await fixture(t);const bad=io(f.url,{transports:['websocket'],reconnection:false});t.after(()=>bad.disconnect());const error=await new Promise(resolve=>bad.once('connect_error',resolve));assert.match(error.message,/Session is missing/);
  const {cookie}=await identity(f.url);const socket=await f.connect(cookie);
  assert.equal((await emit(socket,'position:update',{lat:999,lng:0,source:'manual'})).ok,false);
  assert.equal((await emit(socket,'position:update',{lat:48.841,lng:2.3465,source:'gps',timestamp:Date.now()-120000})).ok,false);
  await request(f.app).patch('/api/me').set('Cookie',cookie).set('Origin','https://evil.example').send({nickname:'bad'}).expect(403);
  await request(f.app).post('/api/points').set('Cookie',cookie).type('form').send({name:'bad'}).expect(415);
});
test('shared CRUD, room meeting candidates, and cascading deletion',async t=>{
  const f=await fixture(t);const {cookie}=await identity(f.url);const socket=await f.connect(cookie);
  const changed=new Promise(resolve=>socket.once('catalog:changed',resolve));
  const created=await request(f.app).post('/api/points').set('Cookie',cookie).send({name:'Test place',description:'',category:'other',lat:48.841,lng:2.3465,is_meeting_place:true}).expect(201);assert.equal((await changed).table,'points_of_interest');
  await request(f.app).patch(`/api/points/${created.body.id}`).set('Cookie',cookie).send({name:'New name'}).expect(200);
  await request(f.app).delete(`/api/points/${created.body.id}`).set('Cookie',cookie).expect(204);
  await request(f.app).post('/api/indoor-directions').set('Cookie',cookie).send({room_id:'a204',instructions:'Invalid',duration_seconds:30}).expect(404);
  const room=await request(f.app).post('/api/rooms').set('Cookie',cookie).send({floor_id:'atlas-0',name:'Meeting',is_meeting_place:true}).expect(201);
  assert.equal((await f.db('points_of_interest').where({room_id:room.body.id})).length,1);
  await request(f.app).patch(`/api/rooms/${room.body.id}`).set('Cookie',cookie).send({is_meeting_place:false}).expect(200);
  assert.equal(Boolean((await f.db('points_of_interest').where({room_id:room.body.id}).first()).is_meeting_place),false);
  await request(f.app).delete(`/api/rooms/${room.body.id}`).set('Cookie',cookie).expect(204);assert.equal((await f.db('points_of_interest').where({room_id:room.body.id})).length,0);
});
test('graph changes refresh version and cache; POIs and positions do not invalidate the Dijkstra cache',async t=>{
  const f=await fixture(t);const {cookie,user}=await identity(f.url);const socket=await f.connect(cookie);const builds=f.services.graph.buildCount;
  await emit(socket,'position:update',{lat:48.841,lng:2.3465,source:'manual'});
  await request(f.app).patch('/api/points/poi-square').set('Cookie',cookie).send({description:'Changes without network updates'}).expect(200);assert.equal(f.services.graph.buildCount,builds);
  const before=await f.services.graph.get();const edge=before.edges.find(e=>e.id==='edge-5');
  await request(f.app).patch(`/api/graph/edges/${edge.id}`).set('Cookie',cookie).send({costs:{walk:50}}).expect(200);
  const after=await f.services.graph.get();assert.equal(after.version,before.version+1);assert.equal(f.services.graph.buildCount,builds+1);assert.equal(after.matrix.cost('gate-west:walk','square:walk'),50);
  assert.equal(f.services.presence.get(user.id).position.lat,48.841);
  await request(f.app).patch('/api/graph/edges/edge-5').set('Cookie',cookie).send({costs:{car:10}}).expect(400);
});
test('REST optimization with two users, tracking, progress, and no persisted GPS positions',async t=>{
  const f=await fixture(t);const a=await identity(f.url),b=await identity(f.url);const sa=await f.connect(a.cookie),sb=await f.connect(b.cookie);
  await emit(sa,'position:update',{lat:48.8400,lng:2.3420,source:'manual'});await emit(sb,'position:update',{lat:48.8400,lng:2.3500,source:'manual'});
  await request(f.app).patch('/api/me').set('Cookie',b.cookie).send({available_at:Date.now()+300000,mode:'car'}).expect(200);
  const result=await request(f.app).post('/api/meetings/optimize').set('Cookie',a.cookie).send({}).expect(200);
  assert.equal(result.body.participants.length,2);assert.ok(result.body.meeting_at>=Date.now()+300000);assert.ok(result.body.participants.every(p=>p.route.segments.length));
  const created=await request(f.app).post('/api/meetings').set('Cookie',a.cookie).send({}).expect(201);assert.equal(created.body.participants.length,2);
  const builds=f.services.graph.buildCount;await new Promise(resolve=>setTimeout(resolve,260));
  await emit(sa,'position:update',{lat:48.841,lng:2.3465,source:'manual'});assert.equal(f.services.graph.buildCount,builds);
  assert.ok(f.services.meetings.tracking.get(a.user.id));
  const participant=await f.db('meeting_participants').first();assert.deepEqual(Object.keys(participant).sort(),['arrival_at','departure_at','meeting_id','travel_seconds','user_id']);
  const columns=await f.db('users').columnInfo();assert.ok(!columns.lat && !columns.lng && !columns.position);
  assert.equal((await emit(sa,'meeting:progress',{meeting_id:created.body.id,state:'arrived'})).ok,true);assert.equal(f.services.meetings.tracking.get(a.user.id).status,'arrived');
  const current=await request(f.app).get('/api/meetings/current').set('Cookie',a.cookie).expect(200);assert.equal(current.body.id,created.body.id);
  await request(f.app).delete(`/api/meetings/${created.body.id}`).set('Cookie',a.cookie).expect(204);assert.equal((await f.services.meetings.current()),null);
});
test('optimization requires a position but accepts imprecise GPS coordinates',async t=>{
  const f=await fixture(t);const {cookie}=await identity(f.url);const socket=await f.connect(cookie);
  await request(f.app).post('/api/meetings/optimize').set('Cookie',cookie).send({}).expect(422);
  await emit(socket,'position:update',{lat:48.841,lng:2.3465,source:'gps',accuracy:500,timestamp:Date.now()});
  const result=await request(f.app).post('/api/meetings/optimize').set('Cookie',cookie).send({}).expect(200);
  assert.equal(result.body.participants.length,1);
});
