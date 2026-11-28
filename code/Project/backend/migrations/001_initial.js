export async function up(db) {
  await db.schema.createTable('users', t => {
    t.string('id', 36).primary(); t.string('nickname', 60).notNullable();
    t.string('mode', 10).notNullable().defaultTo('walk'); t.double('available_at'); t.double('created_at').notNullable();
  });
  await db.schema.createTable('user_sessions', t => {
    t.string('token_hash', 64).primary(); t.string('user_id', 36).notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.double('expires_at').notNullable().index(); t.double('created_at').notNullable();
  });
  await db.schema.createTable('campuses', t => { t.string('id', 36).primary(); t.string('name', 120).notNullable(); t.text('description').notNullable(); t.text('boundary', 'longtext'); t.boolean('is_demo').notNullable().defaultTo(false); });
  await db.schema.createTable('buildings', t => {
    t.string('id', 36).primary(); t.string('campus_id', 36).notNullable().references('id').inTable('campuses').onDelete('CASCADE');
    t.string('name', 120).notNullable(); t.text('description').notNullable(); t.text('geometry', 'longtext').notNullable();
  });
  await db.schema.createTable('graph_nodes', t => {
    t.string('id', 36).primary(); t.string('name', 120).notNullable(); t.double('lat').notNullable(); t.double('lng').notNullable();
    t.string('kind', 20).notNullable(); t.text('modes').notNullable(); t.double('transition_seconds').notNullable().defaultTo(120);
  });
  await db.schema.createTable('building_entrances', t => {
    t.string('id', 36).primary(); t.string('building_id', 36).notNullable().references('id').inTable('buildings').onDelete('CASCADE');
    t.string('name', 120).notNullable(); t.text('description').notNullable(); t.double('lat').notNullable(); t.double('lng').notNullable();
    t.string('node_id', 36).references('id').inTable('graph_nodes').onDelete('SET NULL');
  });
  await db.schema.createTable('floors', t => {
    t.string('id', 36).primary(); t.string('building_id', 36).notNullable().references('id').inTable('buildings').onDelete('CASCADE');
    t.integer('level').notNullable(); t.string('name', 120).notNullable(); t.unique(['building_id', 'level']);
  });
  await db.schema.createTable('rooms', t => {
    t.string('id', 36).primary(); t.string('floor_id', 36).notNullable().references('id').inTable('floors').onDelete('CASCADE');
    t.string('name', 120).notNullable(); t.text('description').notNullable(); t.boolean('is_meeting_place').notNullable().defaultTo(false);
  });
  await db.schema.createTable('indoor_directions', t => {
    t.string('id', 36).primary(); t.string('entrance_id', 36).notNullable().references('id').inTable('building_entrances').onDelete('CASCADE');
    t.string('room_id', 36).notNullable().references('id').inTable('rooms').onDelete('CASCADE');
    t.text('instructions').notNullable(); t.double('duration_seconds').notNullable(); t.unique(['entrance_id', 'room_id']);
  });
  await db.schema.createTable('points_of_interest', t => {
    t.string('id', 36).primary(); t.string('name', 120).notNullable(); t.text('description').notNullable(); t.string('category', 30).notNullable();
    t.double('lat'); t.double('lng'); t.boolean('is_meeting_place').notNullable().defaultTo(false).index();
    t.string('room_id', 36).references('id').inTable('rooms').onDelete('CASCADE');
    t.string('entrance_id', 36).references('id').inTable('building_entrances').onDelete('CASCADE');
    t.string('node_id', 36).references('id').inTable('graph_nodes').onDelete('SET NULL');
  });
  await db.schema.createTable('graph_edges', t => {
    t.string('id', 36).primary();
    t.string('source', 36).notNullable().references('id').inTable('graph_nodes').onDelete('CASCADE');
    t.string('target', 36).notNullable().references('id').inTable('graph_nodes').onDelete('CASCADE');
    t.double('distance_meters').notNullable(); t.text('costs').notNullable(); t.text('geometry', 'longtext').notNullable(); t.boolean('directed').notNullable().defaultTo(false);
  });
  await db.schema.createTable('graph_metadata', t => { t.integer('id').primary(); t.integer('version').notNullable(); });
  await db('graph_metadata').insert({ id: 1, version: 1 });
  await db.schema.createTable('meetings', t => {
    t.string('id', 36).primary(); t.string('point_id', 36).references('id').inTable('points_of_interest').onDelete('SET NULL');
    t.string('place_name', 120).notNullable(); t.double('meeting_at').notNullable(); t.double('created_at').notNullable().index();
    t.boolean('active').notNullable().defaultTo(true).index(); t.integer('graph_version').notNullable();
  });
  await db.schema.createTable('meeting_participants', t => {
    t.string('meeting_id', 36).notNullable().references('id').inTable('meetings').onDelete('CASCADE');
    t.string('user_id', 36).notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.double('travel_seconds').notNullable(); t.double('departure_at').notNullable(); t.double('arrival_at').notNullable();
    t.primary(['meeting_id', 'user_id']);
  });
}
export async function down(db) {
  for (const name of ['meeting_participants', 'meetings', 'graph_metadata', 'graph_edges', 'points_of_interest', 'indoor_directions', 'rooms', 'floors', 'building_entrances', 'graph_nodes', 'buildings', 'campuses', 'user_sessions', 'users']) await db.schema.dropTableIfExists(name);
}
