import { installMontbeliardCampus } from '../src/services/campus-dataset.js';

export async function up(db) {
  // Existing demo installations gain the new campus without losing user work.
  // Empty databases remain empty until the configurable seed step.
  const legacy = await db('campuses').where({ id: 'demo-campus' }).first();
  if (legacy?.is_demo) await installMontbeliardCampus(db);
}

// Shared geographic data and user edits are retained on rollback.
export async function down() {}
