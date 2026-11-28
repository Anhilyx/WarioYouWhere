import { haversine, decodePolyline } from '../algorithms/geo.js';
import { attachToNetwork, accessSegment, partialEdge } from '../algorithms/network-access.js';
import { httpError } from '../middleware/validation.js';

function compactSegments(segments) {
  const result = [];
  for (const segment of segments) {
    const previous = result.at(-1), coordinates = segment.geometry?.coordinates;
    if (previous?.geometry && coordinates && previous.mode === segment.mode && previous.kind === segment.kind && haversine(
      { lng: previous.geometry.coordinates.at(-1)[0], lat: previous.geometry.coordinates.at(-1)[1] },
      { lng: coordinates[0][0], lat: coordinates[0][1] }) < .02) {
      previous.geometry.coordinates.push(...coordinates.slice(1).map(p => [...p]));
      previous.duration_seconds += segment.duration_seconds;
      previous.distance_meters += segment.distance_meters;
      previous.edge_ids.push(segment.edge_id);
    } else result.push({ ...segment, edge_ids: segment.edge_id ? [segment.edge_id] : [], geometry: segment.geometry ? { ...segment.geometry, coordinates: coordinates.map(p => [...p]) } : null });
  }
  return result;
}
export class LocalRoutingProvider {
  constructor(graphService, config) { this.graphService = graphService; this.config = config; }
  async estimate(start, destination, mode) {
    const graph = await this.graphService.get();
    // Users need not stand on an imported edge. In the local Montbeliard demo,
    // allow a walking connector to a nearby road while keeping the bounded
    // offline coverage from inventing routes from far outside the dataset.
    const limit = this.config.offlineAccessMaxMeters || 5000;
    const origins = attachToNetwork(graph, start, mode).filter(p => p.distance <= limit);
    const targets = attachToNetwork(graph, destination, 'walk', true, destination.node_id).filter(p => p.distance <= limit);
    const speed = this.config.accessWalkSpeed || 1.35;
    let best = null;
    const consider = (origin, target, networkCost, details) => {
      const accessStart = accessSegment(start, origin, speed), accessEnd = accessSegment(destination, target, speed, true);
      const duration_seconds = networkCost + (accessStart?.duration_seconds || 0) + (accessEnd?.duration_seconds || 0);
      if (Number.isFinite(duration_seconds) && (!best || duration_seconds < best.duration_seconds)) best = {
        provider: 'local', start, destination, graph_version: graph.version, duration_seconds,
        snap_start_meters: origin.distance, snap_end_meters: target.distance, accessStart, accessEnd, ...details
      };
    };
    for (const origin of origins) for (const target of targets) {
      for (const from of origin.candidates) for (const to of target.candidates) {
        const cost = graph.matrix.cost(from.state, to.state);
        consider(origin, target, from.cost + cost + to.cost, { sourceState: from.state, targetState: to.state, startPartial: from.segment, endPartial: to.segment });
      }
      // Two virtual points on one edge can travel directly without visiting its endpoints.
      if (mode === 'walk' && origin.edge?.id === target.edge?.id && origin.edge && (!origin.edge.directed || target.along >= origin.along)) {
        const direct = partialEdge(origin.edge, mode, origin, target);
        consider(origin, target, direct.duration_seconds, { direct });
      }
    }
    return best;
  }
  async materialize(plan) {
    const graph = await this.graphService.get();
    if (graph.version !== plan.graph_version) throw httpError(409, 'The graph has changed. Calculate the route again.');
    let network;
    if (plan.direct) network = [plan.direct];
    else {
      const path = graph.matrix.reconstruct(plan.sourceState, plan.targetState);
      if (!path) throw httpError(422, 'The path is no longer reachable.');
      network = [plan.startPartial, ...path.edges.map(e => ({ mode: e.mode, kind: 'network', edge_id: e.edge_id, duration_seconds: e.cost, distance_meters: e.distance_meters, geometry: e.geometry, instruction: e.instruction || null })), plan.endPartial];
    }
    const segments = compactSegments([plan.accessStart, ...network, plan.accessEnd].filter(s => s && (s.duration_seconds > 0 || s.distance_meters > 0)));
    return { start: plan.start, destination: plan.destination, provider: 'local', duration_seconds: plan.duration_seconds,
      distance_meters: segments.reduce((sum, segment) => sum + segment.distance_meters, 0), segments,
      snap_start_meters: plan.snap_start_meters, snap_end_meters: plan.snap_end_meters };
  }
}
export class ValhallaRoutingProvider {
  constructor(graphService, config) { this.graphService = graphService; this.config = config; }
  async leg(start, end, mode) {
    let response;
    try {
      response = await fetch(`${this.config.valhallaUrl.replace(/\/$/, '')}/route`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'WarioYouWhere' }, signal: AbortSignal.timeout(this.config.routingTimeout), body: JSON.stringify({ locations: [{ lat: start.lat, lon: start.lng }, { lat: end.lat, lon: end.lng }], costing: mode === 'car' ? 'auto' : 'pedestrian', units: 'kilometers', language: 'en-US' }) });
    } catch { throw httpError(503, 'The Valhalla routing service is unavailable. Check internet access or configure VALHALLA_URL.'); }
    if (response.status === 400) return null;
    if (!response.ok) throw httpError(503, 'The routing engine rejected the request.');
    const data = await response.json();
    if (!data.trip?.legs?.length || !Number.isFinite(data.trip.summary?.time)) throw httpError(502, 'Invalid routing engine response.');
    const segments = data.trip.legs.map(l => ({ mode, kind: 'network', duration_seconds: l.summary.time, distance_meters: l.summary.length * 1000, geometry: { type: 'LineString', coordinates: decodePolyline(l.shape) }, instructions: (l.maneuvers || []).map(m => m.instruction) }));
    const first = segments[0].geometry.coordinates[0], last = segments.at(-1).geometry.coordinates.at(-1);
    if (!first || !last) throw httpError(502, 'The routing engine returned an empty path.');
    const access = (position, coordinate, arriving = false) => {
      const distance = haversine(position, { lng: coordinate[0], lat: coordinate[1] });
      return accessSegment(position, { distance, coordinate }, this.config.accessWalkSpeed || 1.35, arriving);
    };
    const accessStart = access(start, first), accessEnd = access(end, last, true);
    if (accessStart) segments.unshift(accessStart);
    if (accessEnd) segments.push(accessEnd);
    return { duration_seconds: data.trip.summary.time + (accessStart?.duration_seconds || 0) + (accessEnd?.duration_seconds || 0),
      distance_meters: data.trip.summary.length * 1000 + (accessStart?.distance_meters || 0) + (accessEnd?.distance_meters || 0), segments };
  }
  async estimate(start, destination, mode) {
    if (mode === 'walk') {
      const leg = await this.leg(start, destination, 'walk');
      return leg && { ...leg, provider: 'valhalla', start, destination };
    }
    const graph = await this.graphService.get();
    let best = null;
    for (const parking of graph.nodes.filter(n => n.kind === 'parking' && n.modes.includes('car') && n.modes.includes('walk'))) {
      const car = await this.leg(start, parking, 'car');
      if (!car) continue;
      const walk = await this.leg(parking, destination, 'walk');
      if (!walk) continue;
      const duration_seconds = car.duration_seconds + parking.transition_seconds + walk.duration_seconds;
      if (!best || duration_seconds < best.duration_seconds) best = { provider: 'valhalla', start, destination, duration_seconds, distance_meters: car.distance_meters + walk.distance_meters, segments: [...car.segments, { mode: 'transition', duration_seconds: parking.transition_seconds, distance_meters: 0, geometry: null, instruction: `Park at ${parking.name}, then continue on foot.` }, ...walk.segments] };
    }
    return best;
  }
  async materialize(plan) { return plan; }
}
export class RoutingService {
  constructor(provider, repository) { this.provider = provider; this.repository = repository; }
  async destinations(point, catalog) {
    if (point.room_id) {
      const room = catalog.rooms.find(r => r.id === point.room_id);
      const floor = room && catalog.floors.find(f => f.id === room.floor_id);
      const building = floor && catalog.buildings.find(b => b.id === floor.building_id);
      if (!building) return [];
      return [{ ...building, indoor: room.instructions ? { instructions: room.instructions, duration_seconds: room.duration_seconds, room_name: room.name, floor_level: floor.level } : null, building_id: building.id }];
    }
    return [point];
  }
  async estimate(participant, point, catalog) {
    if (!participant.position) return null;
    let best = null;
    for (const destination of await this.destinations(point, catalog)) {
      const outdoor = await this.provider.estimate(participant.position, destination, participant.mode);
      if (!outdoor) continue;
      const indoor_seconds = destination.indoor?.duration_seconds || 0;
      const duration_seconds = outdoor.duration_seconds + indoor_seconds;
      if (!best || duration_seconds < best.duration_seconds) best = { duration_seconds, outdoor, indoor: destination.indoor || null, building: point.room_id ? { id: destination.id, name: destination.name, building_id: destination.building_id } : null };
    }
    return best;
  }
  async materialize(plan) {
    const outdoor = await this.provider.materialize(plan.outdoor);
    return { ...outdoor, duration_seconds: plan.duration_seconds, outdoor_seconds: outdoor.duration_seconds, indoor: plan.indoor, building: plan.building };
  }
  async calculate(participant, point) {
    const plan = await this.estimate(participant, point, await this.repository.snapshot());
    if (!plan) throw httpError(422, 'No connecting route or indoor access is available.');
    return this.materialize(plan);
  }
}
