import { montbeliardDataset as data } from '../src/services/campus-dataset.js';
import { encode } from '../src/repositories/catalog-repository.js';

export async function up(db) {
  if (!await db('campuses').where({ id: data.campus.id }).first()) return;
  await db.transaction(async trx => {
    // Remove only the older imported building records. User-created buildings stay.
    const obsoleteIds = ['umlp-32428347', 'umlp-32428348', 'umlp-155028296', 'umlp-155113726', 'umlp-155113756', 'umlp-304083388'];
    await trx('points_of_interest').whereIn('id', data.points.filter(point => point.id.startsWith('campus-place-')).map(point => point.id)).delete();
    await trx('points_of_interest').whereIn('id', ['umlp-place-32428347', 'umlp-place-32428348', 'umlp-place-155028296', 'umlp-place-155113726', 'umlp-place-155113747', 'umlp-place-155113756', 'umlp-place-155113787', 'umlp-place-304083388']).delete();
    await trx('buildings').whereIn('id', obsoleteIds).delete();
    for (const building of data.buildings) {
      if (await trx('buildings').where({ id: building.id }).first()) await trx('buildings').where({ id: building.id }).update({ name: building.name, description: building.description });
      else await trx('buildings').insert(encode(building));
    }
    // Install the four access links without replacing an edited OSM network.
    for (const [table, rows] of [
      ['graph_nodes', data.nodes.filter(row => row.id.startsWith('campus-access-'))],
      ['graph_edges', data.edges.filter(row => row.id.startsWith('campus-access-'))],
      ['building_entrances', data.entrances],
      ['floors', data.floors], ['rooms', data.rooms], ['indoor_directions', data.directions],
      ['points_of_interest', data.points.filter(point => point.id.startsWith('campus-place-'))],
    ]) for (const row of rows) {
      if (!await trx(table).where({ id: row.id }).first()) await trx(table).insert(encode(row));
      else if (table === 'graph_nodes' && row.building_id) await trx(table).where({ id: row.id }).update({ building_id: row.building_id });
    }
    await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
  });
}

// Geographic and user-edited records are deliberately retained on rollback.
export async function down() {}
