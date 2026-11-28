import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/config/database.js';
import { up as initial } from '../migrations/001_initial.js';
import { up as linkBuildings, down as unlinkBuildings } from '../migrations/005_route_building_links.js';
import { up as restoreNetwork } from '../migrations/006_restore_empty_demo_network.js';
import { installMontbeliardCampus, montbeliardDataset } from '../src/services/campus-dataset.js';

test('building-link migration and rollback preserve populated graph edges, custom costs, and profiles', async t => {
  const db=createDatabase({client:'better-sqlite3',filename:':memory:'});t.after(()=>db.destroy());
  await initial(db);await installMontbeliardCampus(db);
  const edge=await db('graph_edges').first();
  await db('graph_edges').insert({...edge,id:'custom-edge',costs:JSON.stringify({walk:42})});
  await db('users').insert({id:'migration-profile',nickname:'Profile',mode:'walk',created_at:Date.now()});
  const before=await db('graph_edges').orderBy('id');
  await linkBuildings(db);
  assert.deepEqual(await db('graph_edges').orderBy('id'),before);
  await unlinkBuildings(db);
  assert.deepEqual(await db('graph_edges').orderBy('id'),before);
  assert.equal((await db('users')).length,1);
});

test('recovery restores an empty installed STGI network once and preserves existing edited edges', async t => {
  const db=createDatabase({client:'better-sqlite3',filename:':memory:'});t.after(()=>db.destroy());
  await initial(db);await installMontbeliardCampus(db);
  const edge=await db('graph_edges').first();await db('graph_edges').where({id:edge.id}).update({costs:JSON.stringify({walk:42})});
  await restoreNetwork(db);
  assert.equal((await db('graph_edges').where({id:edge.id}).first()).costs,JSON.stringify({walk:42}));
  // Reproduce the damaged state only inside this disposable in-memory database.
  await db('graph_edges').delete();
  const version=(await db('graph_metadata').first()).version;
  await restoreNetwork(db);
  assert.equal((await db('graph_edges')).length,montbeliardDataset.edges.length);
  assert.equal((await db('graph_metadata').first()).version,version+1);
  await restoreNetwork(db);
  assert.equal((await db('graph_metadata').first()).version,version+1);
});
