import { containsPosition, haversine } from '../algorithms/geo.js';
import { LocalRoutingProvider, ValhallaRoutingProvider } from './routing-service.js';

export class HybridRoutingProvider {
  constructor(graphService, config, catalogRepository, external = null) {
    this.graphService = graphService;
    this.catalogRepository = catalogRepository;
    this.local = new LocalRoutingProvider(graphService, config);
    this.external = external || new ValhallaRoutingProvider(graphService, config);
    this.gatewayLimit = config.hybridGatewayLimit || 4;
    this.legCache = new Map();
  }
  async externalLeg(start, end, mode) {
    const key = `${mode}:${start.lat.toFixed(6)},${start.lng.toFixed(6)}:${end.id || `${end.lat.toFixed(6)},${end.lng.toFixed(6)}`}`;
    if (this.legCache.has(key)) return this.legCache.get(key);
    const request = this.external.leg(start, end, mode);
    this.legCache.set(key, request);
    if (this.legCache.size > 512) this.legCache.delete(this.legCache.keys().next().value);
    try { return await request; }
    catch (error) { this.legCache.delete(key); throw error; }
  }
  async estimate(start, destination, mode) {
    const { campuses } = await this.catalogRepository.snapshot();
    const campus = campuses.find(c => containsPosition(c.boundary, destination));
    if (!campus) return this.external.estimate(start, destination, mode);
    if (containsPosition(campus.boundary, start)) return this.local.estimate(start, destination, mode);
    const graph = await this.graphService.get();
    const center = destination;
    const eligible = graph.nodes.filter(n => containsPosition(campus.boundary, n) && n.modes.includes('walk') && (mode === 'car' ? n.kind === 'parking' && n.modes.includes('car') : ['parking', 'road'].includes(n.kind)));
    const parkings = eligible.filter(n => n.kind === 'parking').sort((a, b) => haversine(a, center) - haversine(b, center));
    const roads = eligible.filter(n => n.kind !== 'parking').sort((a, b) => haversine(a, start) - haversine(b, start));
    const gateways = [...parkings, ...roads].slice(0, this.gatewayLimit);
    let best = null;
    for (const gateway of gateways) {
      const localPlan = await this.local.estimate(gateway, destination, 'walk');
      if (!localPlan) continue;
      const externalLeg = await this.externalLeg(start, gateway, mode);
      if (!externalLeg) continue;
      const transition = mode === 'car' ? { mode: 'transition', kind: 'network', duration_seconds: gateway.transition_seconds, distance_meters: 0, geometry: null, instruction: `Park at ${gateway.name}, then continue on foot.` } : null;
      const duration_seconds = externalLeg.duration_seconds + (transition?.duration_seconds || 0) + localPlan.duration_seconds;
      if (!best || duration_seconds < best.duration_seconds) best = { provider: 'hybrid', start, destination, duration_seconds, externalLeg, localPlan, transition };
    }
    return best;
  }
  async materialize(plan) {
    if (plan.provider !== 'hybrid') return plan.provider === 'local' ? this.local.materialize(plan) : this.external.materialize(plan);
    const localRoute = await this.local.materialize(plan.localPlan);
    const segments = [...plan.externalLeg.segments, ...(plan.transition ? [plan.transition] : []), ...localRoute.segments];
    return { provider: 'hybrid', start: plan.start, destination: plan.destination, duration_seconds: plan.duration_seconds, distance_meters: segments.reduce((sum, s) => sum + s.distance_meters, 0), segments };
  }
}
