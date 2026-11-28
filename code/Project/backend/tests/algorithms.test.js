import test from 'node:test';
import assert from 'node:assert/strict';
import { dijkstra } from '../src/algorithms/dijkstra.js';
import { buildMultimodalRouter } from '../src/algorithms/multimodal-graph.js';
import { optimizeMeeting } from '../src/algorithms/meeting-optimizer.js';
import { GraphService } from '../src/services/graph-service.js';
import { LocalRoutingProvider, RoutingService } from '../src/services/routing-service.js';
import { trackingStatus } from '../src/services/meeting-service.js';
const simple = () => dijkstra(['A','B','C','D','E'], [{source:'A',target:'B',cost:120},{source:'B',target:'C',cost:180},{source:'C',target:'D',cost:240},{source:'A',target:'D',cost:1000}]);
test('Dijkstra: shortest costs and predecessors',()=>{
  const m=simple();assert.equal(m.cost('A','B'),120);assert.equal(m.cost('A','C'),300);assert.equal(m.cost('A','D'),540);assert.equal(m.cost('B','D'),420);
  assert.equal(m.predecessor('A','B'),'A');assert.equal(m.predecessor('A','C'),'B');assert.equal(m.predecessor('A','D'),'C');
});
test('Dijkstra path reconstruction and unreachable paths',()=>{
  const m=simple();assert.deepEqual(m.reconstruct('A','D').vertices,['A','B','C','D']);assert.equal(m.reconstruct('A','D').edges.length,3);
  assert.equal(m.cost('D','A'),Infinity);assert.equal(m.reconstruct('D','A'),null);assert.equal(m.reconstruct('A','E'),null);assert.equal(m.cost('unknown','A'),Infinity);assert.deepEqual(m.reconstruct('A','A').vertices,['A']);
});
test('Dijkstra rejects negative edges and selects the cheapest parallel edge',()=>{
  assert.throws(()=>dijkstra(['a','b'],[{source:'a',target:'b',cost:-1}]));
  const m=dijkstra(['a','b'],[{source:'a',target:'b',cost:5},{source:'a',target:'b',cost:2}]);assert.equal(m.cost('a','b'),2);assert.equal(m.reconstruct('a','b').edges[0].cost,2);
});
function multimodal() {
  const nodes=[{id:'home',lat:0,lng:0,modes:['car','walk'],kind:'road'},{id:'parking',lat:0,lng:.001,modes:['car','walk'],kind:'parking',transition_seconds:120},{id:'door',lat:0,lng:.002,modes:['walk'],kind:'entrance'}];
  const edge=(id,source,target,costs,directed=false)=>({id,source,target,costs,directed,distance_meters:100,geometry:{type:'LineString',coordinates:[[nodes.find(n=>n.id===source).lng,0],[nodes.find(n=>n.id===target).lng,0]]}});
  const edges=[edge('e1','home','parking',{car:10,walk:100},true),edge('e2','parking','door',{walk:60})];
  return {nodes,edges,version:1,matrix:buildMultimodalRouter(nodes,edges)};
}
test('multimodal Dijkstra routing: distinct costs, parking, and one-way travel',()=>{
  const {matrix:m}=multimodal();assert.equal(m.cost('home:walk','door:walk'),160);assert.equal(m.cost('home:car','door:walk'),190);
  assert.deepEqual(m.reconstruct('home:car','door:walk').edges.map(e=>e.mode),['car','transition','walk']);
  assert.equal(m.cost('parking:car','home:car'),Infinity);assert.equal(m.cost('door:walk','home:walk'),Infinity);
  assert.equal(m.cost('door:walk','parking:walk'),60);assert.equal(m.cost('door:walk','parking:car'),Infinity);
});
test('reverse geometry for the return journey on an undirected edge',()=>{
  const {matrix:m}=multimodal();assert.deepEqual(m.reconstruct('door:walk','parking:walk').edges[0].geometry.coordinates,[[.002,0],[.001,0]]);
});
test('cache initialized once, reused, and invalidated only by graph changes',async()=>{
  let graph=multimodal();const service=new GraphService({read:async()=>graph});const first=await service.get();await Promise.all([service.get(),service.get()]);assert.equal(service.buildCount,1);
  // Positions, presence, and POIs never call invalidate.
  assert.equal((await service.get()).matrix,first.matrix);
  graph={...graph,version:2,edges:graph.edges.map(e=>e.id==='e2'?{...e,costs:{walk:20}}:e)};service.invalidate();assert.equal((await service.get()).matrix.cost('home:walk','door:walk'),120);assert.equal(service.buildCount,2);
});
test('invalidation during a graph read never publishes a stale cache',async()=>{
  let release, reads=0;const state=multimodal();const service=new GraphService({read:async()=>{reads++;if(reads===1)await new Promise(r=>{release=r;});return {...state,version:reads};}});
  const pending=service.get();await Promise.resolve();service.invalidate();release();const graph=await pending;assert.equal(graph.version,2);assert.equal(service.buildCount,2);
});
test('local routing: distant positions outside offline coverage are unreachable; driving still includes parking',async()=>{
  const provider=new LocalRoutingProvider({get:async()=>multimodal()},{snapMeters:10});assert.equal(await provider.estimate({lat:2,lng:2},{lat:0,lng:.002},'walk'),null);
  const plan=await provider.estimate({lat:0,lng:0},{lat:0,lng:.002},'car');const route=await provider.materialize(plan);assert.equal(route.duration_seconds,190);assert.equal(route.distance_meters,200);assert.equal(route.segments[1].mode,'transition');
});
test('room routes end at the building marker and include configured indoor time',async()=>{
  const graph=multimodal();const provider=new LocalRoutingProvider({get:async()=>graph},{snapMeters:10});const routing=new RoutingService(provider,{});
  const catalog={
    rooms:[{id:'room',floor_id:'floor',name:'B204',instructions:'Take the stairs to floor two.',duration_seconds:20}],
    floors:[{id:'floor',building_id:'building',level:2}],
    buildings:[{id:'building',name:'Building B',lat:0,lng:.002}],
  };
  const plan=await routing.estimate({position:{lat:0,lng:0},mode:'walk'},{id:'poi-room',name:'B204',room_id:'room'},catalog);
  assert.equal(plan.outdoor.destination.lat,0);
  assert.equal(plan.outdoor.destination.lng,.002);
  assert.equal(plan.duration_seconds,180);

  const route=await routing.materialize(plan);
  assert.equal(route.indoor.instructions,'Take the stairs to floor two.');
  assert.equal(route.outdoor_seconds,160);
});
test('optimization: 50-minute availability delay plus 10-minute travel gives a meeting in 60 minutes',async()=>{
  const now=1000000;const result=await optimizeMeeting([{id:'a',available_at:null},{id:'b',available_at:now+50*60000}],[{id:'x'}],async p=>({duration_seconds:p.id==='a'?1200:600}),now);
  assert.equal(result.wait_seconds,3600);assert.equal(result.meeting_at,now+3600000);assert.equal(result.participants[0].arrival_at,now+1200000);assert.equal(result.participants[1].departure_at,now+3000000);
});
test('optimization: equal latest arrivals are resolved by total travel time',async()=>{
  const costs={x:{a:100,b:50},y:{a:100,b:10}};
  const result=await optimizeMeeting([{id:'a'},{id:'b'}],[{id:'x'},{id:'y'}],async(p,l)=>({duration_seconds:costs[l.id][p.id]}),0);assert.equal(result.place.id,'y');assert.equal(result.total_travel_seconds,110);
});
test('unreachable candidates are excluded; no reachable candidate returns an explicit error',async()=>{
  const result=await optimizeMeeting([{id:'a'}],[{id:'x'},{id:'y'}],async(p,l)=>l.id==='x'?null:{duration_seconds:10},100);assert.equal(result.place.id,'y');assert.equal(result.rejected.length,1);
  await assert.rejects(()=>optimizeMeeting([{id:'a'}],[{id:'x'}],async()=>null),{status:422});await assert.rejects(()=>optimizeMeeting([],[{id:'x'}],async()=>null),{status:422});
});
test('past availability starts now and the selected place minimizes the latest arrival',async()=>{
  const result=await optimizeMeeting([{id:'a',available_at:10},{id:'b'}],[{id:'slow'},{id:'fast'}],async(p,l)=>({duration_seconds:l.id==='slow'?100:20}),1000);assert.equal(result.place.id,'fast');assert.equal(result.participants[0].departure_at,1000);
});
test('tracking tolerance: small inaccuracies do not trigger late alerts',()=>{assert.equal(trackingStatus(110000,100000,120),'on-time');assert.equal(trackingStatus(230000,100000,120),'late');assert.equal(trackingStatus(100000,230000,120),'early');});
