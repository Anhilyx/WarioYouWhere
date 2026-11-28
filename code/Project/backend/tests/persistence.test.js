import { seed as seedSynthetic } from './fixtures/synthetic-campus.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { createDatabase } from '../src/config/database.js';
import { backendRoot } from '../src/config/env.js';
import { createApplication } from '../src/app.js';
test('identity and meeting persist after closing and reopening an on-disk SQLite database',async()=>{
  const root=path.resolve(backendRoot,'data');await fs.mkdir(root,{recursive:true});const folder=await fs.mkdtemp(path.join(root,'session-test-'));const filename=path.join(folder,'test.sqlite');
  assert.ok(path.resolve(filename).startsWith(root+path.sep));
  let db,application;
  try {
    db=createDatabase({client:'better-sqlite3',filename});await db.migrate.latest();await seedSynthetic(db);application=await createApplication(db, { montbeliardOnly: false });
    const initial=await request(application.app).get('/api/me').expect(200);const cookie=initial.headers['set-cookie'][0];const id=initial.body.id;
    await request(application.app).patch('/api/me').set('Cookie',cookie).send({nickname:'Persistent profile'}).expect(200);
    application.services.presence.connect({...initial.body,nickname:'Persistent profile'},'test-socket');application.services.presence.updatePosition(id,{lat:48.841,lng:2.3465,source:'manual',accuracy:0});
    const meeting=await request(application.app).post('/api/meetings').set('Cookie',cookie).send({}).expect(201);
    await application.close();application=null;await db.destroy();db=null;
    db=createDatabase({client:'better-sqlite3',filename});application=await createApplication(db, { montbeliardOnly: false });
    const restored=await request(application.app).get('/api/me').set('Cookie',cookie).expect(200);assert.equal(restored.body.id,id);assert.equal(restored.body.nickname,'Persistent profile');
    const current=await request(application.app).get('/api/meetings/current').set('Cookie',cookie).expect(200);assert.equal(current.body.id,meeting.body.id);assert.equal(current.body.participants[0].route,null);
    assert.equal(application.services.presence.online().length,0);
  } finally {
    if(application)await application.close();if(db)await db.destroy();
    // Only the explicitly created test file; no recursive deletion.
    await fs.unlink(filename);await fs.rmdir(folder);
  }
});
