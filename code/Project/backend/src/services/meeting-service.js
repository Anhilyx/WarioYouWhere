import { optimizeMeeting } from '../algorithms/meeting-optimizer.js';
import { httpError } from '../middleware/validation.js';
export function trackingStatus(arrivalAt, meetingAt, toleranceSeconds) {
  const delta = (arrivalAt - meetingAt) / 1000;
  return delta > toleranceSeconds ? 'late' : delta < -toleranceSeconds ? 'early' : 'on-time';
}
export class MeetingService {
  constructor({ presence, catalog, routing, graph, repository, config, broadcast }) {
    Object.assign(this, { presence, catalog, routing, graph, repository, config, broadcast });
    this.routes = new Map(); this.progress = new Map(); this.tracking = new Map(); this.generation = 0;
  }
  async optimize() {
    const participants = this.presence.online();
    const missing = participants.filter(p => !p.position || Date.now() - p.position.updated_at > this.config.staleSeconds * 1000);
    if (missing.length) throw httpError(422, `Missing or stale positions: ${missing.map(p => p.nickname).join(', ')}. Set positions on the map or enable geolocation again.`);
    const catalog = await this.catalog.snapshot();
    const candidates = catalog.points_of_interest.filter(p => p.is_meeting_place && (!p.room_id || catalog.rooms.find(r => r.id === p.room_id)?.is_meeting_place));
    let result;
    try { result = await optimizeMeeting(participants, candidates, (p, place) => this.routing.estimate(p, place, catalog)); }
    catch (error) {
      if (this.config.routingProvider === 'local' && error.status === 422 && error.message.startsWith('No place is reachable')) {
        throw httpError(422, 'The local graph only covers the UMLP campus and nearby streets. Long-distance trips such as Belfort to Montbeliard require hybrid routing with an available Valhalla service.');
      }
      throw error;
    }
    const detailed = [];
    for (const { plan, ...participant } of result.participants) detailed.push({ ...participant, route: await this.routing.materialize(plan) });
    return { ...result, participants: detailed, graph_version: (await this.graph.get()).version };
  }
  async create() {
    // Recompute server-side: never trust a client's previous preview or claimed durations.
    if (this.creating) throw httpError(409, 'A meeting is already being created.');
    this.creating = true;
    try {
      const result = await this.optimize();
      const meeting = await this.repository.create(result, result.graph_version);
      this.generation++; this.routes.clear(); this.progress.clear(); this.tracking.clear();
      for (const p of result.participants) this.routes.set(p.user_id, p.route);
      this.active = meeting;
      const view = this.decorate(meeting);
      this.broadcast('meeting:changed', view);
      return view;
    } finally { this.creating = false; }
  }
  decorate(meeting) {
    return meeting && { ...meeting, participants: meeting.participants.map(p => ({ ...p, route: this.routes.get(p.user_id) || null, tracking: this.tracking.get(p.user_id) || null })) };
  }
  async current() {
    if (!this.active) this.active = await this.repository.current();
    if (this.config.montbeliardOnly && this.active && !await this.catalog.get('points_of_interest', this.active.point_id)) return null;
    return this.decorate(this.active);
  }
  async get(id) {
    const m = await this.repository.get(id);
    if (this.config.montbeliardOnly && m && !await this.catalog.get('points_of_interest', m.point_id)) return null;
    return this.active?.id === id ? this.decorate(m) : m;
  }
  async finish(id) {
    if ((await this.current())?.id !== id) throw httpError(404, 'Active meeting not found.');
    await this.repository.finish(id); this.generation++; this.active = null; this.routes.clear(); this.progress.clear(); this.tracking.clear();
    this.broadcast('meeting:changed', null);
  }
  async updateProgress(userId, data) {
    const meeting = await this.current();
    if (!meeting || meeting.id !== data.meeting_id || !meeting.participants.some(p => p.user_id === userId)) throw httpError(403, 'You are not a participant in this active meeting.');
    if (data.state === 'indoor' && !this.routes.get(userId)?.indoor) throw httpError(400, 'This route has no configured indoor segment.');
    this.progress.set(userId, { state: data.state, since: Date.now() });
    await this.track(userId);
  }
  async track(userId) {
    if (this.busy?.has(userId)) return;
    this.busy ||= new Set(); this.busy.add(userId);
    const generation = this.generation;
    try {
      const meeting = await this.current();
      if (!meeting?.participants.some(p => p.user_id === userId)) return;
      const participant = this.presence.get(userId), now = Date.now();
      let update = { user_id: userId, updated_at: now, status: 'offline', remaining_seconds: null, estimated_arrival_at: null };
      const progress = this.progress.get(userId);
      if (progress?.state === 'arrived') update = { ...update, status: 'arrived', remaining_seconds: 0, estimated_arrival_at: progress.since };
      else if (participant) {
        const position = participant.position;
        if (progress?.state === 'indoor') {
          const duration = this.routes.get(userId)?.indoor?.duration_seconds;
          const remaining = Math.max(0, duration - (now - progress.since) / 1000);
          update = { ...update, status: 'indoor', remaining_seconds: remaining, estimated_arrival_at: now + remaining * 1000, note: 'Estimate based on indoor instructions; confirm your arrival.' };
        } else if (!position || now - position.updated_at > this.config.staleSeconds * 1000) update.status = 'stale';
        else {
          const point = await this.catalog.get('points_of_interest', meeting.point_id);
          const plan = point && await this.routing.estimate({ ...participant, mode: progress?.state === 'walking' ? 'walk' : participant.mode }, point, await this.catalog.snapshot());
          if (plan) {
            const route = await this.routing.materialize(plan);
            const estimated_arrival_at = Math.max(now, participant.available_at || now) + route.duration_seconds * 1000;
            const tolerance = Math.max(this.config.trackingTolerance, position.accuracy / 1.35);
            update = { ...update, status: trackingStatus(estimated_arrival_at, meeting.meeting_at, tolerance), remaining_seconds: route.duration_seconds, estimated_arrival_at, delta_seconds: (estimated_arrival_at - meeting.meeting_at) / 1000 };
            if (generation === this.generation) this.routes.set(userId, route);
          } else update.status = 'unreachable';
        }
      }
      if (generation !== this.generation) return;
      this.tracking.set(userId, update);
      this.broadcast('meeting:tracking', { meeting_id: meeting.id, ...update, route: this.routes.get(userId) || null });
    } finally { this.busy.delete(userId); }
  }
  async refresh() { const meeting = await this.current(); if (meeting) for (const p of meeting.participants) await this.track(p.user_id); }
}
