import test from 'node:test';
import assert from 'node:assert/strict';
import { duration, pointPosition, lineDistance } from '../src/services/format.js';
test('duration formatting handles missing values and seconds',()=>{assert.equal(duration(null),'—');assert.equal(duration(0),'0 s');assert.equal(duration(61),'2 min');assert.equal(duration(3600),'1 h 0 min');});
test('a room inherits its building marker location without indoor GPS',()=>{
  const catalog={rooms:[{id:'r',floor_id:'f'}],floors:[{id:'f',building_id:'b'}],buildings:[{id:'b',lat:1,lng:2}]};
  assert.deepEqual(pointPosition({room_id:'r'},catalog),{lat:1,lng:2});
  assert.equal(pointPosition({lat:null,lng:null},catalog),null);
});
test('distance follows every segment of the geometry',()=>{const direct=lineDistance([[0,0],[.001,0]]);const bent=lineDistance([[0,0],[0,.001],[.001,0]]);assert.ok(direct>111 && direct<112);assert.ok(bent>direct*2);});
