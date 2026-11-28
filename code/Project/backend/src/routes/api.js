import { Router } from 'express';
import { catalogController } from '../controllers/catalog-controller.js';
import { schemas, profileSchema, routeSchema, connectionSchema, httpError } from '../middleware/validation.js';
import { haversine } from '../algorithms/geo.js';
import { createConnection } from '../services/graph-connections.js';
export function apiRoutes(services) {
  const { db, sessions, presence, catalogRepository, catalogService, graphRepository, graph, routing, meetings, broadcast, config } = services;
  const router = Router();
  router.get('/health', (req, res) => res.json({ status: 'ok', routing_provider: config.routingProvider, position_stale_seconds: config.staleSeconds, access_walk_speed_mps: config.accessWalkSpeed }));
  router.get('/me', async (req, res) => res.json(await sessions.resolve(req, res, true)));
  router.use(async (req, res, next) => {
    req.user = await sessions.resolve(req, res);
    if (!req.user) throw httpError(401, 'Identity is missing. Reload the page to renew your session.');
    next();
  });
  async function updateUser(user, body) {
    const data = profileSchema.parse(body);
    if (data.available_at != null && data.available_at > Date.now() + 365 * 86400000) throw httpError(400, 'Availability must be within one year.');
    await db('users').where({ id: user.id }).update(data);
    const updated = await db('users').where({ id: user.id }).first();
    presence.updateProfile(updated); broadcast('presence:changed', presence.online());
    await meetings.track(user.id);
    return updated;
  }
  services.updateUser = updateUser;
  router.patch('/me', async (req, res) => res.json(await updateUser(req.user, req.body)));
  router.get('/users/online', (req, res) => res.json(presence.online()));
  router.get('/catalog', async (req, res) => res.json(await catalogRepository.snapshot()));
  const resources = { campuses: 'campuses', buildings: 'buildings', floors: 'floors', rooms: 'rooms', points: 'points_of_interest' };
  for (const [path, table] of Object.entries(resources)) {
    const controller = catalogController(catalogService, catalogRepository, table);
    router.get(`/${path}`, controller.list); router.post(`/${path}`, controller.create);
    router.patch(`/${path}/:id`, controller.update); router.delete(`/${path}/:id`, controller.delete);
  }
  router.get('/graph', async (req, res) => res.json(await graph.publicGraph()));
  router.post('/graph/connections', async (req, res) => {
    const data = connectionSchema.parse(req.body);
    await graph.withMutation(async () => {
      const result = await createConnection(db, await graph.get(), data, config.maxGraphNodes);
      graph.invalidate(); await graph.get();
      broadcast('graph:changed', await graph.publicGraph());
      res.status(201).json(result);
    });
  });
  async function checkGraph(table, data, existingId) {
    const state = await graph.get();
    if (table === 'graph_nodes') {
      if (!existingId && state.nodes.length >= config.maxGraphNodes) throw httpError(422, `The local graph is limited to ${config.maxGraphNodes} nodes. Use an external engine for a larger network.`);
      for (const edge of state.edges.filter(e => e.source === existingId || e.target === existingId)) {
        const coordinate = edge.source === existingId ? edge.geometry.coordinates[0] : edge.geometry.coordinates.at(-1);
        if (haversine(data, { lng: coordinate[0], lat: coordinate[1] }) > 3 || Object.keys(edge.costs).some(m => !data.modes.includes(m))) throw httpError(400, 'Remove or update the edges before moving this node or changing its transport modes.');
      }
      const points = await catalogRepository.list('points_of_interest', { node_id: existingId || '__none__' });
      if (points.some(p => haversine(p, data) > 3 || !data.modes.includes('walk'))) throw httpError(400, 'Unlink places before moving this node or removing walking access.');
      return;
    }
      const source = state.nodes.find(n => n.id === data.source), target = state.nodes.find(n => n.id === data.target);
      if (!source || !target) throw httpError(400, 'Node not found.');
      for (const node of [source, target]) {
        if (!state.edges.some(e => e.source === node.id || e.target === node.id) && !node.building_id) throw httpError(400, 'Both route ends must connect to a road or a building.');
      }
    if (Object.keys(data.costs).some(m => !source.modes.includes(m) || !target.modes.includes(m))) throw httpError(400, 'Edge modes must be allowed by both nodes.');
    const coordinates = data.geometry.coordinates;
    if (haversine(source, { lng: coordinates[0][0], lat: coordinates[0][1] }) > 3 || haversine(target, { lng: coordinates.at(-1)[0], lat: coordinates.at(-1)[1] }) > 3) throw httpError(400, 'The geometry must start and end at the corresponding nodes.');
    let length = 0;
    for (let i = 1; i < coordinates.length; i++) length += haversine({ lng: coordinates[i-1][0], lat: coordinates[i-1][1] }, { lng: coordinates[i][0], lat: coordinates[i][1] });
    if (Math.abs(length - data.distance_meters) > Math.max(5, length * .05)) throw httpError(400, 'The distance must match the geometry (tolerance: 5% or 5 meters).');
  }
  for (const [path, table] of [['nodes', 'graph_nodes'], ['edges', 'graph_edges']]) {
    for (const [method, action] of [['post', 'create'], ['patch', 'update'], ['delete', 'delete']]) router[method](`/graph/${path}${method === 'post' ? '' : '/:id'}`, async (req, res) => {
      await graph.withMutation(async () => {
      const existing = req.params.id && await catalogRepository.get(table, req.params.id);
      if (req.params.id && !existing) throw httpError(404, 'Object not found.');
      const { id, ...previous } = existing || {};
      const data = action === 'delete' ? null : schemas[table].parse(action === 'update' ? { ...previous, ...req.body } : req.body);
      if (data) await checkGraph(table, data, req.params.id);
      const result = await graphRepository.change(table, action, req.params.id, data);
      graph.invalidate(); await graph.get(); broadcast('graph:changed', await graph.publicGraph());
      if (method === 'delete') res.status(204).end(); else res.status(method === 'post' ? 201 : 200).json(result);
      });
    });
  }
  router.post('/routes/calculate', async (req, res) => {
    const data = routeSchema.parse(req.body);
    const point = data.point_id
      ? await catalogRepository.get('points_of_interest', data.point_id)
      : data.building_id
        ? await catalogRepository.get('buildings', data.building_id)
        : await catalogRepository.get('rooms', data.room_id);
    if (!point) throw httpError(404, data.point_id ? 'Place not found.' : data.building_id ? 'Building not found.' : 'Room not found.');
    const { geometry, entrance_id, ...cleanPoint } = point;
    const destination = data.building_id ? { ...cleanPoint, id: point.id, room_id: null, lat: point.lat, lng: point.lng } : data.room_id ? { id: point.id, room_id: point.id, name: point.name } : cleanPoint;
    const participant = presence.get(req.user.id) || req.user;
    res.json(await routing.calculate({ ...participant, position: data.start || participant.position, mode: data.mode || participant.mode }, destination));
  });
  router.post('/meetings/optimize', async (req, res) => res.json(await meetings.optimize()));
  router.post('/meetings', async (req, res) => res.status(201).json(await meetings.create()));
  router.get('/meetings/current', async (req, res) => res.json(await meetings.current()));
  router.get('/meetings/:id', async (req, res) => { const result = await meetings.get(req.params.id); if (!result) throw httpError(404, 'Meeting not found.'); res.json(result); });
  router.delete('/meetings/:id', async (req, res) => { await meetings.finish(req.params.id); res.status(204).end(); });
  router.use((req, res) => res.status(404).json({ error: 'API route not found.' }));
  return router;
}
