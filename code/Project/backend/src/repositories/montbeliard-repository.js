import { CatalogRepository } from './catalog-repository.js';

export const inMontbeliard = p => p.lat >= 47.46 && p.lat <= 47.55 && p.lng >= 6.74 && p.lng <= 6.87;
export class MontbeliardRepository extends CatalogRepository {
  async snapshot() {
    const data = await new CatalogRepository(this.db).snapshot();
    data.buildings = data.buildings.filter(b => inMontbeliard(b)).map(({ geometry, ...building }) => building);
    const buildings = new Set(data.buildings.map(b => b.id));
    data.campuses = data.campuses.filter(c => c.id !== 'demo-campus' && (!c.boundary || (c.boundary.type === 'Polygon' ? c.boundary.coordinates.flat() : c.boundary.coordinates.flat(2)).every(([lng, lat]) => inMontbeliard({ lng, lat }))));
    data.building_entrances = [];
    data.floors = data.floors.filter(f => buildings.has(f.building_id));
    const floors = new Set(data.floors.map(f => f.id));
    data.rooms = data.rooms.filter(r => floors.has(r.floor_id));
    const rooms = new Set(data.rooms.map(r => r.id));
    // Indoor guidance now belongs to its room and starts at the building marker.
    data.indoor_directions = data.rooms.filter(room => room.instructions).map(room => ({ id: `room-direction-${room.id}`, room_id: room.id, instructions: room.instructions, duration_seconds: room.duration_seconds }));
    data.points_of_interest = data.points_of_interest.filter(p => p.room_id ? rooms.has(p.room_id) : inMontbeliard(p)).map(({ entrance_id, ...point }) => point);
    return data;
  }
  async list(table, filter = {}) {
    const data = await this.snapshot();
    return data[table] ? data[table].filter(row => Object.entries(filter).every(([k, v]) => row[k] === v)) : super.list(table, filter);
  }
  async get(table, id) { return (await this.list(table, { id }))[0] || null; }
}
