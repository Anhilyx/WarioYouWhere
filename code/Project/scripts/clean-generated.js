import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));

/** Removes generated output without touching the user's local application database. */
async function remove(relative) {
  const target = path.resolve(root, relative);
  if (!target.startsWith(path.resolve(root) + path.sep)) throw new Error('Cleanup target outside the project.');
  await fs.rm(target, { recursive: true, force: true });
}
const generatedDirectories = [
  'test-results',
  'playwright-report',
  'artifacts',
  '.cache/testing',
  'frontend/dist',
  'frontend/node_modules/.vite',
];

for (const directory of generatedDirectories) {
  await remove(directory);
}

const data = path.join(root, 'backend/data');
for (const name of await fs.readdir(data).catch(() => [])) {
  const isBrowserTestDatabase = /^e2e-\d+\.sqlite(?:-wal|-shm)?$/.test(name);
  const isSessionFixture = /^session-test-/.test(name);
  const isDownloadedDataset = ['montbeliard-osm.xml', 'montbeliard-parsed.json'].includes(name);

  if (isBrowserTestDatabase || isSessionFixture || isDownloadedDataset) {
    await remove(`backend/data/${name}`);
  }
}

console.log('Generated test files cleaned. Application database preserved.');
