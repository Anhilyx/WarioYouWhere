import { seed as seedSynthetic } from './fixtures/synthetic-campus.js';
import { createDatabase } from '../src/config/database.js';
import { createApplication } from '../src/app.js';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
export async function fixture(t) {
  const db = createDatabase({ client: 'better-sqlite3', filename: ':memory:' });
  await db.migrate.latest(); await seedSynthetic(db);
  const app = await createApplication(db, { montbeliardOnly: false });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const sockets = [];
  t.after(async () => { for (const socket of sockets) socket.disconnect(); await app.close(); await db.destroy(); });
  return { ...app, db, url, async connect(cookie) {
    const socket = io(url, { extraHeaders: { Cookie: cookie, Origin: 'http://localhost:8080' }, transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise((resolve,reject) => { socket.once('connect',resolve); socket.once('connect_error',reject); });
    return socket;
  } };
}
export async function poll(predicate, timeout = 5000) {
  const start = Date.now();
  while (!predicate()) { if (Date.now() - start > timeout) assert.fail('Real-time condition was not reached'); await new Promise(resolve => setTimeout(resolve, 20)); }
}
export function emit(socket, event, body) { return new Promise((resolve,reject) => socket.timeout(5000).emit(event,body,(error,reply) => error ? reject(error) : resolve(reply))); }
export async function identity(url) {
  const response = await fetch(`${url}/api/me`);
  return { user: await response.json(), cookie: response.headers.get('set-cookie').split(';')[0] };
}
