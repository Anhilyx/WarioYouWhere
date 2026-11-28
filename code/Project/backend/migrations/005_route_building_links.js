export async function up(db) {
  if (['better-sqlite3', 'sqlite3'].includes(db.client.config.client)) {
    // SQLite supports an inline nullable reference without rebuilding the table.
    // Knex's constraint rebuild can trigger cascades on referencing graph edges.
    await db.raw('ALTER TABLE graph_nodes ADD COLUMN building_id varchar(36) REFERENCES buildings(id) ON DELETE SET NULL');
    await db.schema.alterTable('graph_nodes', t => t.index('building_id'));
  } else {
    await db.schema.alterTable('graph_nodes', t => {
      t.string('building_id', 36).nullable().references('id').inTable('buildings').onDelete('SET NULL').index();
    });
  }
  for (const entrance of await db('building_entrances').where({ name: 'Route access' }).whereNotNull('node_id')) {
    await db('graph_nodes').where({ id: entrance.node_id, kind: 'entrance' }).update({ building_id: entrance.building_id });
  }
}
export async function down(db) {
  if (['better-sqlite3', 'sqlite3'].includes(db.client.config.client)) {
    await db.schema.alterTable('graph_nodes', t => t.dropIndex('building_id'));
    await db.raw('ALTER TABLE graph_nodes DROP COLUMN building_id');
  } else await db.schema.alterTable('graph_nodes', t => { t.dropForeign('building_id'); t.dropIndex('building_id'); t.dropColumn('building_id'); });
}
