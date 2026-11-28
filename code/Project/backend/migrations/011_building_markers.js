function centerOf(value) {
  const geometry = typeof value === 'string' ? JSON.parse(value) : value;
  const ring = geometry?.type === 'Polygon' ? geometry.coordinates[0] : geometry?.coordinates?.[0]?.[0];
  const points = (ring || []).slice(0, -1);
  if (!points.length) return null;
  return { lat: points.reduce((sum, point) => sum + point[1], 0) / points.length, lng: points.reduce((sum, point) => sum + point[0], 0) / points.length };
}

export async function up(db) {
  if (!await db.schema.hasColumn('buildings', 'lat')) await db.schema.alterTable('buildings', table => table.double('lat'));
  if (!await db.schema.hasColumn('buildings', 'lng')) await db.schema.alterTable('buildings', table => table.double('lng'));
  if (!await db.schema.hasColumn('rooms', 'instructions')) await db.schema.alterTable('rooms', table => table.text('instructions').nullable());
  if (!await db.schema.hasColumn('rooms', 'duration_seconds')) await db.schema.alterTable('rooms', table => table.double('duration_seconds').notNullable().defaultTo(0));

  for (const building of await db('buildings')) {
    const position = centerOf(building.geometry);
    if (position) await db('buildings').where({ id: building.id }).update(position);
  }
  const entrances = await db('building_entrances');
  for (const point of await db('points_of_interest').whereNotNull('entrance_id')) {
    const entrance = entrances.find(item => item.id === point.entrance_id);
    const building = entrance && await db('buildings').where({ id: entrance.building_id }).first();
    if (building) await db('points_of_interest').where({ id: point.id }).update({ lat: building.lat, lng: building.lng });
  }
  for (const room of await db('rooms')) {
    const direction = await db('indoor_directions').where({ room_id: room.id }).orderBy('duration_seconds').first();
    if (direction) await db('rooms').where({ id: room.id }).update({ instructions: direction.instructions, duration_seconds: direction.duration_seconds });
  }
}

export async function down() { /* Keep added coordinates and room directions so rollback cannot erase user edits. */ }
