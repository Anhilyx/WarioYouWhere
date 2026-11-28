import { randomUUID } from 'node:crypto';
import { decode } from './catalog-repository.js';
export class MeetingRepository {
  constructor(db) { this.db = db; }
  async create(result, graphVersion) {
    const id = randomUUID();
    await this.db.transaction(async trx => {
      await trx('meetings').where({ active: true }).update({ active: false });
      await trx('meetings').insert({ id, point_id: result.place.id, place_name: result.place.name, meeting_at: result.meeting_at, created_at: Date.now(), active: true, graph_version: graphVersion });
      await trx('meeting_participants').insert(result.participants.map(p => ({ meeting_id: id, user_id: p.user_id, travel_seconds: p.travel_seconds, departure_at: p.departure_at, arrival_at: p.arrival_at })));
    });
    return this.get(id);
  }
  async get(id) {
    const meeting = decode(await this.db('meetings').where({ id }).first());
    if (!meeting) return null;
    const participants = await this.db('meeting_participants as p').join('users as u', 'u.id', 'p.user_id').where('p.meeting_id', id).select('p.*', 'u.nickname');
    return { ...meeting, participants };
  }
  async current() { const row = await this.db('meetings').where({ active: true }).orderBy('created_at', 'desc').first(); return row ? this.get(row.id) : null; }
  async finish(id) { await this.db('meetings').where({ id }).update({ active: false }); }
}
