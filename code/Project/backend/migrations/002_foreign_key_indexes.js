// InnoDB automatically maintains these FK indexes. Add them explicitly for
// SQLite; duplicating/replacing InnoDB's indexes can prevent a clean rollback.
const indexes = [
  ['user_sessions','user_id'], ['buildings','campus_id'],
  ['building_entrances','building_id'], ['building_entrances','node_id'],
  ['rooms','floor_id'], ['indoor_directions','room_id'],
  ['points_of_interest','room_id'], ['points_of_interest','entrance_id'], ['points_of_interest','node_id'],
  ['graph_edges','source'], ['graph_edges','target'], ['meetings','point_id'], ['meeting_participants','user_id'],
];
export async function up(db) {
  if (db.client.config.client === 'mysql2') return;
  for (const [table,column] of indexes) await db.schema.alterTable(table,t=>t.index([column],`${table}_${column}_idx`));
}
export async function down(db) {
  if (db.client.config.client === 'mysql2') return;
  for (const [table,column] of [...indexes].reverse()) await db.schema.alterTable(table,t=>t.dropIndex([column],`${table}_${column}_idx`));
}
