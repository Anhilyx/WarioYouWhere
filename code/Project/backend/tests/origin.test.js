import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { isAllowedOrigin } from '../src/middleware/origin.js';
import { fixture, identity } from './helpers.js';

test('same-origin loopback, LAN, and HTTPS requests are accepted without allowing other websites', () => {
  const check = (origin, host, encrypted = false) => isAllowedOrigin({ headers: { origin, host }, socket: { encrypted } }, ['http://localhost:8080']);
  assert.equal(check('http://127.0.0.1:8080', '127.0.0.1:8080'), true);
  assert.equal(check('http://192.168.1.110:8080', '192.168.1.110:8080'), true);
  assert.equal(check('https://campus.example', 'campus.example', true), true);
  assert.equal(check('http://localhost:3000', 'localhost:3000'), true);
  assert.equal(check('http://localhost:8080', '127.0.0.1:3000'), true);
  for (const origin of ['https://evil.example', 'http://127.0.0.1:8081', 'null', 'http://127.0.0.1:8080/']) assert.equal(check(origin, '127.0.0.1:8080'), false);
});

test('a same-origin POST through a loopback address reaches optimization instead of being blocked', async t => {
  const f = await fixture(t), { cookie } = await identity(f.url);
  const response = await request(f.app).post('/api/meetings/optimize').set('Cookie', cookie)
    .set('Host', '127.0.0.1:8080').set('Origin', 'http://127.0.0.1:8080').send({});
  assert.notEqual(response.status, 403);
  assert.notEqual(response.body.error, 'Origin is not allowed.');
  await request(f.app).post('/api/meetings/optimize').set('Cookie', cookie)
    .set('Host', '127.0.0.1:8080').set('Origin', 'https://evil.example').send({}).expect(403);
});
