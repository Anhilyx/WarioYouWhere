export async function up(db) {
  // The fictional Paris places had no campus foreign key in the original schema.
  const ids = ['poi-square', 'poi-cafe', 'poi-parking-w', 'poi-parking-e'];
  await db('points_of_interest').whereIn('id', ids).whereBetween('lat', [48.8, 48.9]).whereBetween('lng', [2.3, 2.4]).delete();
}

export async function down() {}
