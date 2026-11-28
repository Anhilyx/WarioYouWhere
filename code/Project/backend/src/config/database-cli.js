import { createDatabase } from './database.js';
const db = createDatabase();
try {
  const action = process.argv[2];
  if (action === 'migrate') console.log(await db.migrate.latest());
  else if (action === 'rollback') console.log(await db.migrate.rollback());
  else if (action === 'seed') console.log(await db.seed.run());
  else throw new Error('Unknown command');
} finally { await db.destroy(); }
