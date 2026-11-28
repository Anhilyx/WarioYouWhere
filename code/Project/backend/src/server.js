import { createDatabase, initializeDatabase } from './config/database.js';
import { config } from './config/env.js';
import { createApplication } from './app.js';
const db = createDatabase();
try {
  await initializeDatabase(db);
  const application = await createApplication(db);
  application.server.listen(config.port, config.host, () => console.log(`WarioYouWhere API: http://localhost:${config.port} · routing: ${config.routingProvider}`));
  let closing = false;
  const close = async () => { if (closing) return; closing = true; await application.close(); await db.destroy(); process.exit(0); };
  process.on('SIGINT', close); process.on('SIGTERM', close);
} catch (error) { console.error(error); await db.destroy(); process.exitCode = 1; }
