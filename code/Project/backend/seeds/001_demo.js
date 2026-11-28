import { installMontbeliardCampus } from '../src/services/campus-dataset.js';
export async function seed(db) {
  if (await db('campuses').first()) { console.log('Existing campus data preserved.'); return; }
  await installMontbeliardCampus(db);
}
