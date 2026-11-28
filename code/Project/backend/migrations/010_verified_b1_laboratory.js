import { montbeliardDataset as data } from '../src/services/campus-dataset.js';
import { encode } from '../src/repositories/catalog-repository.js';

export async function up(db) {
  if (!await db('buildings').where({ id: 'umlp-155113787' }).first()) return;
  const floor = data.floors.find(row => row.id === 'campus-floor-b-2');
  const room = data.rooms.find(row => row.id === 'campus-room-b1');
  await db.transaction(async trx => {
    if (!await trx('floors').where({ id: floor.id }).first()) await trx('floors').insert(encode(floor));
    if (!await trx('rooms').where({ id: room.id }).first()) await trx('rooms').insert(encode(room));
  });
}

export async function down() {}
