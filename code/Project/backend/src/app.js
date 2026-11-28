import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import path from 'node:path';
import fs from 'node:fs';
import { config as defaultConfig, projectRoot } from './config/env.js';
import { CatalogRepository } from './repositories/catalog-repository.js';
import { MontbeliardRepository, inMontbeliard } from './repositories/montbeliard-repository.js';
import { GraphRepository } from './repositories/graph-repository.js';
import { MeetingRepository } from './repositories/meeting-repository.js';
import { GraphService } from './services/graph-service.js';
import { SessionService } from './services/session-service.js';
import { PresenceService } from './services/presence-service.js';
import { CatalogService } from './services/catalog-service.js';
import { LocalRoutingProvider, ValhallaRoutingProvider, RoutingService } from './services/routing-service.js';
import { HybridRoutingProvider } from './services/hybrid-routing-provider.js';
import { MeetingService } from './services/meeting-service.js';
import { apiRoutes } from './routes/api.js';
import { registerSockets } from './sockets/index.js';
import { errorHandler } from './middleware/validation.js';
import { isAllowedOrigin } from './middleware/origin.js';
export async function createApplication(db, overrides = {}) {
  const config = { ...defaultConfig, ...overrides };
  const app = express(), server = createServer(app);
  const allowed = req => isAllowedOrigin(req, config.origins);
  const io = new Server(server, { cors: { origin: true, credentials: true }, allowRequest: (req, callback) => callback(null, allowed(req)), maxHttpBufferSize: 20000, pingInterval: 15000, pingTimeout: 10000 });
  io.engine.use((req, res, next) => {
    if (!allowed(req)) { res.writeHead(403); res.end('Origin is not allowed.'); return; }
    next();
  });
  const broadcast = (event, data) => io.emit(event, data);
  const catalogRepository = config.montbeliardOnly ? new MontbeliardRepository(db) : new CatalogRepository(db), graphRepository = new GraphRepository(db, config.montbeliardOnly ? inMontbeliard : undefined), graph = new GraphService(graphRepository);
  const sessions = new SessionService(db, config), presence = new PresenceService();
  const provider = config.routingProvider === 'hybrid' ? new HybridRoutingProvider(graph, config, catalogRepository) : config.routingProvider === 'valhalla' ? new ValhallaRoutingProvider(graph, config) : new LocalRoutingProvider(graph, config);
  const routing = new RoutingService(provider, catalogRepository);
  const meetings = new MeetingService({ presence, catalog: catalogRepository, routing, graph, repository: new MeetingRepository(db), config, broadcast });
  const catalogService = new CatalogService(catalogRepository, graph, broadcast, config.montbeliardOnly ? inMontbeliard : undefined);
  const services = { db, sessions, presence, catalogRepository, catalogService, graphRepository, graph, routing, meetings, broadcast, config };
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!allowed(req)) return res.status(403).json({ error: 'Origin is not allowed.' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    if (['POST','PATCH'].includes(req.method) && !req.is('application/json')) return res.status(415).json({ error: 'Content-Type application/json is required.' });
    next();
  });
  app.use(cors((req, callback) => callback(null, { origin: allowed(req), credentials: true })));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRoutes(services));
  const dist = path.join(projectRoot, 'frontend', 'dist');
  if (fs.existsSync(dist)) { app.use(express.static(dist)); app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html'))); }
  app.use(errorHandler);
  registerSockets(io, services);
  await graph.get();
  const timer = setInterval(() => meetings.refresh().catch(console.error), 10000); timer.unref();
  return { app, server, io, services, async close() { clearInterval(timer); await new Promise(resolve => io.close(resolve)); if (server.listening) await new Promise(resolve => server.close(resolve)); } };
}
