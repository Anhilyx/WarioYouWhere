import { seed as seedSynthetic } from './fixtures/synthetic-campus.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createDatabase } from '../src/config/database.js';
import { up as upgradeDemoText } from '../migrations/003_english_demo_content.js';

test('English demo migration translates legacy content and preserves edits, sessions, and graph version', async t => {
  const db = createDatabase({ client: 'better-sqlite3', filename: ':memory:' });
  t.after(() => db.destroy());
  await db.migrate.latest();
  await seedSynthetic(db);

  // Encoded historical fixture values keep the current source text in English.
  const legacy = value => Buffer.from(value, 'base64').toString('utf8');
  await db('graph_nodes').where({ id: 'garden' }).update({ name: legacy('SmFyZGlu') });
  await db('rooms').where({ id: 'library' }).update({ name: legacy('QmlibGlvdGjDqHF1ZQ==') });
  await db('points_of_interest').where({ id: 'poi-square' }).update({ name: legacy('UGxhY2UgY2VudHJhbGU=') });
  await db('buildings').where({ id: 'boreal' }).update({ name: 'My custom library' });
  await db('indoor_directions').where({ id: 'indoor-1' }).update({ instructions: 'My custom directions' });
  const now = Date.now();
  const user = { id: 'existing-user', nickname: 'My chosen nickname', mode: 'walk', available_at: null, created_at: now };
  const session = { token_hash: createHash('sha256').update('existing-token').digest('hex'), user_id: user.id, created_at: now, expires_at: now + 86400000 };
  await db('users').insert(user);
  await db('user_sessions').insert(session);
  const { version } = await db('graph_metadata').where({ id: 1 }).first();
  await db('meetings').insert({ id: 'existing-meeting', point_id: 'poi-square', place_name: legacy('UGxhY2UgY2VudHJhbGU='), meeting_at: now, created_at: now, active: true, graph_version: version });

  await upgradeDemoText(db);
  assert.equal((await db('graph_nodes').where({ id: 'garden' }).first()).name, 'Garden');
  assert.equal((await db('rooms').where({ id: 'library' }).first()).name, 'Library');
  assert.equal((await db('points_of_interest').where({ id: 'poi-square' }).first()).name, 'Central plaza');
  assert.equal((await db('meetings').where({ id: 'existing-meeting' }).first()).place_name, 'Central plaza');
  assert.equal((await db('buildings').where({ id: 'boreal' }).first()).name, 'My custom library');
  assert.equal((await db('indoor_directions').where({ id: 'indoor-1' }).first()).instructions, 'My custom directions');
  assert.deepEqual(await db('users').where({ id: user.id }).first(), user);
  assert.deepEqual(await db('user_sessions').where({ user_id: user.id }).first(), session);
  assert.equal((await db('graph_metadata').where({ id: 1 }).first()).version, version);

  await upgradeDemoText(db);
  assert.equal((await db('meetings').where({ id: 'existing-meeting' }).first()).place_name, 'Central plaza');
  assert.equal((await db('buildings').where({ id: 'boreal' }).first()).name, 'My custom library');
});
