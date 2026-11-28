export async function up(db) {
  // Only the original fictional seed is removed; identities and custom campuses remain.
  const demo = await db('campuses').where({ id: 'demo-campus', is_demo: true }).first();
  if (!demo) return;
  await db.transaction(async trx => {
    await trx('campuses').where({ id: demo.id }).delete();
    // The old schema did not associate graph nodes with a campus.
    const oldIds = ['road-west', 'road-junction', 'parking-west', 'road-east', 'parking-east', 'gate-west', 'square', 'gate-east', 'a-main', 'a-side', 'b-main', 'b-side', 'cafe', 'garden'];
    await trx('graph_nodes').whereIn('id', oldIds).whereBetween('lat', [48.8, 48.9]).whereBetween('lng', [2.3, 2.4]).delete();
    await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
  });
}

export async function down() {}
