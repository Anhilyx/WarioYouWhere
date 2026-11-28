import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const backendRoot = fileURLToPath(new URL('../../', import.meta.url));
export const projectRoot = path.dirname(backendRoot.slice(0, -1));
dotenv.config({ path: path.join(projectRoot, '.env'), quiet: true });
const number = (key, fallback) => {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid configuration: ${key}`);
  return value;
};
export const config = {
  port: number('BACKEND_PORT', 3000), host: process.env.HOST || '0.0.0.0',
  origins: (process.env.FRONTEND_ORIGIN || 'http://localhost:8080').split(',').map(s => s.trim()),
  montbeliardOnly: process.env.MONTBELIARD_ONLY !== 'false',
  dbClient: process.env.DB_CLIENT || 'better-sqlite3',
  sqliteFilename: process.env.SQLITE_FILENAME || './data/mobility.sqlite',
  mysql: { host: process.env.MYSQL_HOST || '127.0.0.1', port: number('MYSQL_PORT', 3306), database: process.env.MYSQL_DATABASE || 'mobility', user: process.env.MYSQL_USER || 'mobility', password: process.env.MYSQL_PASSWORD || '' },
  autoMigrate: process.env.AUTO_MIGRATE !== 'false', seedDemo: process.env.SEED_DEMO !== 'false',
  cookieName: process.env.COOKIE_NAME || 'mobility_session', cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionDays: number('SESSION_DAYS', 3650), routingProvider: process.env.ROUTING_PROVIDER || 'hybrid',
  valhallaUrl: process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de', routingTimeout: number('ROUTING_TIMEOUT_MS', 15000),
  maxGraphNodes: number('GRAPH_MAX_NODES', 400), staleSeconds: number('POSITION_STALE_SECONDS', 60),
  accessWalkSpeed: number('ACCESS_WALK_SPEED_MPS', 1.35),
  offlineAccessMaxMeters: number('OFFLINE_ACCESS_MAX_METERS', 5000),
  hybridGatewayLimit: number('HYBRID_GATEWAY_LIMIT', 4),
  trackingTolerance: number('TRACKING_TOLERANCE_SECONDS', 120),
};
if (!['better-sqlite3', 'mysql2'].includes(config.dbClient)) throw new Error('DB_CLIENT: better-sqlite3 or mysql2');
if (!['local', 'valhalla', 'hybrid'].includes(config.routingProvider)) throw new Error('ROUTING_PROVIDER: local, valhalla, or hybrid');
