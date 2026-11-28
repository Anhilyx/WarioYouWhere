import { montbeliardDataset } from '../src/services/campus-dataset.js';
import { encode } from '../src/repositories/catalog-repository.js';

export async function up(db) {
  // Repair installations affected by migration 005's former SQLite table rebuild.
  // Never replace an existing or edited network.
  if (!await db('campuses').where({ id: 'umlp-montbeliard' }).first() || await db('graph_edges').first()) return;
  const nodes = new Set((await db('graph_nodes').select('id')).map(n => n.id));
  const edges = montbeliardDataset.edges.filter(e => nodes.has(e.source) && nodes.has(e.target));
  for (let i = 0; i < edges.length; i += 50) await db('graph_edges').insert(edges.slice(i, i + 50).map(encode));
  if (edges.length) await db('graph_metadata').where({ id: 1 }).increment('version', 1);
}
export async function down() { /* Retain recovered geographic data. */ }
