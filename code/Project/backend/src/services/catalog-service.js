import { CatalogRepository } from '../repositories/catalog-repository.js';
import { schemas, httpError } from '../middleware/validation.js';
import { haversine } from '../algorithms/geo.js';
export class CatalogService {
  constructor(repository, graph, broadcast, allowedPosition = () => true) { this.repository = repository; this.graph = graph; this.broadcast = broadcast; this.allowedPosition = allowedPosition; }
  async validateRelations(table, data, repository) {
    if (data.lat != null && data.lng != null && !this.allowedPosition(data)) throw httpError(400, 'This place must be in Montbeliard.');
    if (table === 'buildings' && !this.allowedPosition(data)) throw httpError(400, 'This building must be in Montbeliard.');
    if (table === 'rooms' || table === 'floors') {
      // Parent changes would silently invalidate existing indoor itineraries.
      const parent = { rooms: 'floor_id', floors: 'building_id' }[table];
      if (data._existing && data[parent] !== data._existing[parent]) throw httpError(400, 'Moving an object between buildings or floors requires recreating it.');
    }
    if (table === 'points_of_interest' && data.node_id) {
      const node = await repository.get('graph_nodes', data.node_id);
      if (!node || !node.modes.includes('walk') || haversine(node, data) > 3) throw httpError(400, 'The place node must allow walking and be within 3 meters.');
    }
  }
  async mutate(table, action, id, body) {
    if (table === 'buildings' && action !== 'create') return this.graph.withMutation(() => this.mutateUnlocked(table, action, id, body));
    return this.mutateUnlocked(table, action, id, body);
  }
  async mutateUnlocked(table, action, id, body) {
    const result = await this.repository.db.transaction(async trx => {
      const repository = new CatalogRepository(trx);
      const existing = id ? await repository.get(table, id) : null;
      if (id && !existing) throw httpError(404, 'Object not found.');
      if (action === 'delete') {
        if (table === 'buildings') {
          const nodes = await trx('graph_nodes').where({ building_id: id });
          for (const node of nodes) if (await trx('graph_edges').where({ source: node.id }).orWhere({ target: node.id }).first()) throw httpError(409, 'Remove connected routes before deleting this building.');
        }
        await repository.delete(table, id);
        return null;
      }
      const { id: ignored, ...previous } = existing || {};
      const previousInput = { ...previous };
      delete previousInput.geometry;
      delete previousInput.entrance_id;
      const data = schemas[table].parse(action === 'update' ? { ...previousInput, ...body } : body);
      await this.validateRelations(table, { ...data, _existing: existing }, repository);
      // The legacy NOT NULL geometry column is kept for existing installations; it is not read or exposed.
      const compatibilityData = table === 'buildings' && action === 'create'
        ? { ...data, geometry: { type: 'Polygon', coordinates: [[[data.lng - 0.000001, data.lat - 0.000001], [data.lng + 0.000001, data.lat - 0.000001], [data.lng + 0.000001, data.lat + 0.000001], [data.lng - 0.000001, data.lat + 0.000001], [data.lng - 0.000001, data.lat - 0.000001]]] } }
        : data;
      const row = action === 'create' ? await repository.create(table, compatibilityData) : await repository.update(table, id, data);
      if (table === 'rooms') {
        const points = await repository.list('points_of_interest', { room_id: row.id });
        if (row.is_meeting_place && !points.length) await repository.create('points_of_interest', { name: row.name, description: row.description, category: 'room', room_id: row.id, node_id: null, lat: null, lng: null, is_meeting_place: true });
        for (const point of points) await repository.update('points_of_interest', point.id, { is_meeting_place: row.is_meeting_place });
      }
      return row;
    });
    this.broadcast('catalog:changed', { table, action, id: result?.id || id });
    return result;
  }
}
