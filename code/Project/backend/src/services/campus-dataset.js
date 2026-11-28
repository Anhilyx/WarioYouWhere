import fs from 'node:fs';
import { encode } from '../repositories/catalog-repository.js';

export const montbeliardDataset = JSON.parse(fs.readFileSync(new URL('../../datasets/umlp-montbeliard.json', import.meta.url), 'utf8'));

function withBuildingMarker(building) {
  if (Number.isFinite(building.lat) && Number.isFinite(building.lng)) return building;

  const geometry = typeof building.geometry === 'string'
    ? JSON.parse(building.geometry)
    : building.geometry;
  const ring = geometry?.type === 'Polygon'
    ? geometry.coordinates[0]
    : geometry?.coordinates?.[0]?.[0];
  const vertices = (ring || []).slice(0, -1);
  if (!vertices.length) return building;

  return {
    ...building,
    lat: vertices.reduce((total, [, latitude]) => total + latitude, 0) / vertices.length,
    lng: vertices.reduce((total, [longitude]) => total + longitude, 0) / vertices.length,
  };
}

export async function installMontbeliardCampus(db) {
  if (await db('campuses').where({ id: montbeliardDataset.campus.id }).first()) return false;
  const hasBuildingLink = await db.schema.hasColumn('graph_nodes', 'building_id');
  const hasBuildingMarkers = await db.schema.hasColumn('buildings', 'lat');
  const buildings = montbeliardDataset.buildings.map(withBuildingMarker);
  const compatibleBuildings = hasBuildingMarkers
    ? buildings
    : buildings.map(({ lat, lng, ...building }) => building);

  await db.transaction(async trx => {
    await trx('campuses').insert(encode(montbeliardDataset.campus));
    for (const [table, rows] of [
      // Migrations run before seeds on a fresh database, so seed marker coordinates here too.
      ['buildings', compatibleBuildings],
      ['graph_nodes', montbeliardDataset.nodes.map(node => hasBuildingLink ? node : (({ building_id, ...rest }) => rest)(node))], ['graph_edges', montbeliardDataset.edges],
      ['building_entrances', montbeliardDataset.entrances],
      ['floors', montbeliardDataset.floors], ['rooms', montbeliardDataset.rooms], ['indoor_directions', montbeliardDataset.directions],
      ['points_of_interest', montbeliardDataset.points]
    ]) {
      for (let i = 0; i < rows.length; i += 50) await trx(table).insert(rows.slice(i, i + 50).map(encode));
    }
    await trx('graph_metadata').where({ id: 1 }).increment('version', 1);
  });
  return true;
}
