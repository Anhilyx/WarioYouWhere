import knex from 'knex';
import fs from 'node:fs';
import path from 'node:path';
import { config, backendRoot } from './env.js';
export function createDatabase(overrides = {}) {
  const filename = overrides.filename || path.resolve(backendRoot, config.sqliteFilename);
  const client = overrides.client || config.dbClient;
  if (client === 'better-sqlite3' && filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  return knex({
    client, connection: client === 'mysql2' ? config.mysql : { filename },
    useNullAsDefault: client === 'better-sqlite3',
    pool: client === 'better-sqlite3' ? { min: 1, max: 1, afterCreate(connection, done) { connection.pragma('foreign_keys = ON'); done(null, connection); } } : { min: 0, max: 10 },
    migrations: { directory: path.join(backendRoot, 'migrations') },
    seeds: { directory: path.join(backendRoot, 'seeds') },
  });
}
export async function initializeDatabase(db) {
  if (config.autoMigrate) await db.migrate.latest();
  if (config.seedDemo && !(await db('campuses').first())) await db.seed.run();
}
