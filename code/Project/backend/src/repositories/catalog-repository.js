import { randomUUID } from 'node:crypto';
const jsonFields = new Set(['geometry', 'boundary', 'modes', 'costs']);
const booleanFields = new Set(['is_meeting_place', 'is_demo', 'directed', 'active']);

function transformFields(record, transform) {
  return Object.fromEntries(
    Object.entries(record).map(([field, value]) => [field, transform(field, value)]),
  );
}

/** Converts database-encoded JSON and boolean columns into application values. */
export function decode(row) {
  if (!row) return null;

  return transformFields(row, (field, value) => {
    if (jsonFields.has(field) && value != null) {
      return typeof value === 'string' ? JSON.parse(value) : value;
    }
    return booleanFields.has(field) ? Boolean(value) : value;
  });
}

/** Encodes application JSON values before they are written through Knex. */
export function encode(row) {
  return transformFields(row, (field, value) =>
    jsonFields.has(field) && value != null ? JSON.stringify(value) : value,
  );
}

export class CatalogRepository {
  constructor(db) {
    this.db = db;
  }

  async list(table, filter = {}) {
    const rows = await this.db(table).where(filter).orderBy('id');
    return rows.map(decode);
  }

  async get(table, id) {
    return decode(await this.db(table).where({ id }).first());
  }

  async create(table, data) {
    const id = randomUUID();
    await this.db(table).insert(encode({ ...data, id }));
    return this.get(table, id);
  }

  async update(table, id, data) {
    await this.db(table).where({ id }).update(encode(data));
    return this.get(table, id);
  }

  async delete(table, id) {
    return this.db(table).where({ id }).delete();
  }

  async snapshot() {
    const names = ['campuses', 'buildings', 'building_entrances', 'floors', 'rooms', 'indoor_directions', 'points_of_interest'];
    const values = await Promise.all(names.map(name => this.list(name)));
    const data = Object.fromEntries(names.map((name, index) => [name, values[index]]));
    const directions = new Map();
    for (const direction of data.indoor_directions) {
      const current = directions.get(direction.room_id);
      if (!current || direction.duration_seconds < current.duration_seconds) {
        directions.set(direction.room_id, direction);
      }
    }
    data.buildings = data.buildings.map(({ geometry, ...building }) => building);
    data.building_entrances = [];
    data.rooms = data.rooms.map(room => {
      const direction = directions.get(room.id);
      return { ...room, instructions: room.instructions || direction?.instructions || '', duration_seconds: room.duration_seconds || direction?.duration_seconds || 0 };
    });
    data.indoor_directions = data.rooms.filter(room => room.instructions).map(room => ({ id: `room-direction-${room.id}`, room_id: room.id, instructions: room.instructions, duration_seconds: room.duration_seconds }));
    data.points_of_interest = data.points_of_interest.map(({ entrance_id, ...point }) => point);
    return data;
  }
}
