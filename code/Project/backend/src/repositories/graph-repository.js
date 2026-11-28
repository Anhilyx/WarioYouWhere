import { randomUUID } from 'node:crypto';
import { decode, encode } from './catalog-repository.js';
export class GraphRepository {
  constructor(db, includeNode = () => true) { this.db = db; this.includeNode = includeNode; }
  async read() {
    return this.db.transaction(async trx => {
      const version = (await trx('graph_metadata').where({ id: 1 }).first()).version;
      const nodes = (await trx('graph_nodes').orderBy('id')).map(decode).filter(this.includeNode);
      const ids = new Set(nodes.map(n => n.id));
      const edges = (await trx('graph_edges').orderBy('id')).map(decode).filter(e => ids.has(e.source) && ids.has(e.target));
      return { version, nodes, edges };
    });
  }
  async change(table, action, id, data) {
    return this.db.transaction(async trx => {
      const targetId = id || randomUUID();
      if (action === 'create') await trx(table).insert(encode({ ...data, id: targetId }));
      else if (action === 'update') await trx(table).where({ id }).update(encode(data));
      else await trx(table).where({ id }).delete();
      await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
      return decode(await trx(table).where({ id: targetId }).first());
    });
  }
}
