import { createHash } from 'node:crypto';

// Only unchanged built-in demo text is upgraded. Hashes identify legacy text
// without retaining French literals in the English codebase. User edits survive.
const translations = [
  {
    table: 'graph_nodes', id: 'garden', field: 'name',
    hash: '1676010b6aac77add78bb686931fb535c1a46fcddbbfe54a07c7cd67e40c4a4b', value: 'Garden'
  },
  {
    table: 'rooms', id: 'library', field: 'name',
    hash: '709acc9ef56e24849bbb9a4d2bd9d990bd0d1f22a1990cce7ca0af37f1c7bfea', value: 'Library'
  },
  {
    "table": "campuses",
    "id": "demo-campus",
    "field": "name",
    "hash": "3b673427aaf49e3753fc4c8755ef37cc1ea69dd49ecd9e63cc60dae3d78483bf",
    "value": "WarioYouWhere Demo Campus (fictional)"
  },
  {
    "table": "campuses",
    "id": "demo-campus",
    "field": "description",
    "hash": "1aeb1540c395bf04d4aaea3b7c47843938f8af30527f0d3923fac6707f282da2",
    "value": "Fictional teaching dataset. The buildings and paths do not represent a real campus."
  },
  {
    "table": "buildings",
    "id": "atlas",
    "field": "description",
    "hash": "0efc3caa90e52da0be7e24e0302d631b765c2ab1a97166c3bf30765921fb102a",
    "value": "Fictional teaching building"
  },
  {
    "table": "buildings",
    "id": "boreal",
    "field": "name",
    "hash": "c3683e38e2d80c4d16ff2be6d408239dc900776efa8efcfe6d856e2759943b39",
    "value": "Boreal"
  },
  {
    "table": "buildings",
    "id": "boreal",
    "field": "description",
    "hash": "224a669c7e540579118dde109e653ecbc8c4751b53827b313950d998f943e7bf",
    "value": "Fictional library"
  },
  {
    "table": "graph_nodes",
    "id": "road-west",
    "field": "name",
    "hash": "65ea8ef0c7a6b13fb44b05881f4ff66b783ccd84a3e2ea3cdcdf21fba869b9f2",
    "value": "West starting point"
  },
  {
    "table": "graph_nodes",
    "id": "road-junction",
    "field": "name",
    "hash": "23bab16846805fcb223d810a6d5393c3b98f777399fe3b41943a00fa33cc08fb",
    "value": "Junction"
  },
  {
    "table": "graph_nodes",
    "id": "parking-west",
    "field": "name",
    "hash": "526375fef4f375b020a1c731b3a08eeac39d4fcf7f2827abe1c7968c8fe51898",
    "value": "West parking"
  },
  {
    "table": "graph_nodes",
    "id": "road-east",
    "field": "name",
    "hash": "07724eecb4d9da00ca6f8bcbea70977785ceecaf47ab29ba9ee255d9fe42b06a",
    "value": "East starting point"
  },
  {
    "table": "graph_nodes",
    "id": "parking-east",
    "field": "name",
    "hash": "98d803de4f351406875d4484453047c355783d8e0a280a4db665c7d956834fa8",
    "value": "East parking"
  },
  {
    "table": "graph_nodes",
    "id": "gate-west",
    "field": "name",
    "hash": "c095eec16479360f72a2643120c31b0c8bc7b289a52d1f67052d0d7b0049388f",
    "value": "West gate"
  },
  {
    "table": "graph_nodes",
    "id": "square",
    "field": "name",
    "hash": "ca77927ef8956a3a106f2e24d94bca55e2417987d1437d6f1275c09f9ab793dc",
    "value": "Central plaza"
  },
  {
    "table": "graph_nodes",
    "id": "gate-east",
    "field": "name",
    "hash": "8f612a166b316438550d6708ee681b3bbadb6eb763a1709723d7172845b77dfc",
    "value": "East gate"
  },
  {
    "table": "graph_nodes",
    "id": "a-main",
    "field": "name",
    "hash": "181d65b9d53f2ceaebbdf8bddf29400c55ac701c24c46ed654362a3752d77520",
    "value": "Atlas — south entrance"
  },
  {
    "table": "graph_nodes",
    "id": "a-side",
    "field": "name",
    "hash": "5723a82380e831e7a9454537727d020fa37e59c791d24807b17d8024827b1a69",
    "value": "Atlas — east entrance"
  },
  {
    "table": "graph_nodes",
    "id": "b-main",
    "field": "name",
    "hash": "657ad0c5aa5f4c8212a1f580253ef0e406f5ed33b266bc6deedd7603797e6aec",
    "value": "Boreal — south entrance"
  },
  {
    "table": "graph_nodes",
    "id": "b-side",
    "field": "name",
    "hash": "523b8c420e5da48d7f676c39bb4818bf8e62e486b1364fe31d7d3b6f9fe97e2d",
    "value": "Boreal — east entrance"
  },
  {
    "table": "graph_nodes",
    "id": "cafe",
    "field": "name",
    "hash": "46a7eb737c10f890f5a1657208f56528625c7c13309c07a6a9fde639fe085d23",
    "value": "Cafeteria"
  },
  {
    "table": "building_entrances",
    "id": "atlas-main",
    "field": "name",
    "hash": "0ce65cd2317b94c8a13ebdae081ffd5593499cfd95b2b8e28bc48b3fe3c9daf8",
    "value": "South entrance"
  },
  {
    "table": "building_entrances",
    "id": "atlas-main",
    "field": "description",
    "hash": "622dc37bcc1cb65e9187ea2f79e8195b9faca677b2c4ef3925f31d6cab28cfc8",
    "value": "Fictional entrance"
  },
  {
    "table": "building_entrances",
    "id": "atlas-side",
    "field": "name",
    "hash": "570d6e2ad785c4f9338df26ceccd6343a7d2c899b41c66517ee4cba92f4645cd",
    "value": "East entrance"
  },
  {
    "table": "building_entrances",
    "id": "atlas-side",
    "field": "description",
    "hash": "622dc37bcc1cb65e9187ea2f79e8195b9faca677b2c4ef3925f31d6cab28cfc8",
    "value": "Fictional entrance"
  },
  {
    "table": "building_entrances",
    "id": "boreal-main",
    "field": "name",
    "hash": "0ce65cd2317b94c8a13ebdae081ffd5593499cfd95b2b8e28bc48b3fe3c9daf8",
    "value": "South entrance"
  },
  {
    "table": "building_entrances",
    "id": "boreal-main",
    "field": "description",
    "hash": "622dc37bcc1cb65e9187ea2f79e8195b9faca677b2c4ef3925f31d6cab28cfc8",
    "value": "Fictional entrance"
  },
  {
    "table": "building_entrances",
    "id": "boreal-side",
    "field": "name",
    "hash": "570d6e2ad785c4f9338df26ceccd6343a7d2c899b41c66517ee4cba92f4645cd",
    "value": "East entrance"
  },
  {
    "table": "building_entrances",
    "id": "boreal-side",
    "field": "description",
    "hash": "622dc37bcc1cb65e9187ea2f79e8195b9faca677b2c4ef3925f31d6cab28cfc8",
    "value": "Fictional entrance"
  },
  {
    "table": "floors",
    "id": "atlas-0",
    "field": "name",
    "hash": "4221e5fc3e0d8fa25b833f7aaaea1d218d756062757a5e9cb3a2267f853da093",
    "value": "Ground floor"
  },
  {
    "table": "floors",
    "id": "atlas-2",
    "field": "name",
    "hash": "db70ace51a862bead21fad6e511133711fb7753cb865ffb00877bed81196f61f",
    "value": "Second floor"
  },
  {
    "table": "floors",
    "id": "boreal-0",
    "field": "name",
    "hash": "4221e5fc3e0d8fa25b833f7aaaea1d218d756062757a5e9cb3a2267f853da093",
    "value": "Ground floor"
  },
  {
    "table": "rooms",
    "id": "a204",
    "field": "description",
    "hash": "e9fdf7eefab198dbaa20841b3fca504bb2e6f7749c46d40350d7fd0a53bc5697",
    "value": "Study room"
  },
  {
    "table": "rooms",
    "id": "a001",
    "field": "description",
    "hash": "0164cf45cda540194439d942991a64756ec91f029ea5e4e4a80bf588f854599d",
    "value": "Classroom"
  },
  {
    "table": "rooms",
    "id": "library",
    "field": "description",
    "hash": "c2be3285567708cb800fedb73ac64cff55278938ce2eaea68e376b484abc2e63",
    "value": "Reading area"
  },
  {
    "table": "indoor_directions",
    "id": "indoor-1",
    "field": "instructions",
    "hash": "5290968ecda533fbe626a0f95884c9de6dcb64e2829a891c761ec024570aa663",
    "value": "Enter from the south. Cross the lobby to the stairs on the left. Go up to the second floor. Turn right and continue to room A204."
  },
  {
    "table": "indoor_directions",
    "id": "indoor-2",
    "field": "instructions",
    "hash": "4f14f0fa1760263ea43b5ea557ccae9f1c3d4c6a7fddfb61d13671b1d8fded82",
    "value": "Enter from the east. Take the stairs ahead to the second floor. Room A204 is on the left."
  },
  {
    "table": "indoor_directions",
    "id": "indoor-3",
    "field": "instructions",
    "hash": "ab315d2d46a3469e7ae0a33d730e634feed8ab862428d182157bea96f1d48174",
    "value": "Enter from the south. Walk straight through the lobby. The library is at the far end on the right."
  },
  {
    "table": "indoor_directions",
    "id": "indoor-4",
    "field": "instructions",
    "hash": "4058cc4b84733629776c7d78c3799f0b3da0220cab788fdc3846ae2539f5eeaf",
    "value": "Enter from the east. Follow the corridor to the main lobby. Turn left toward the library."
  },
  {
    "table": "points_of_interest",
    "id": "poi-square",
    "field": "name",
    "hash": "ca77927ef8956a3a106f2e24d94bca55e2417987d1437d6f1275c09f9ab793dc",
    "value": "Central plaza"
  },
  {
    "table": "points_of_interest",
    "id": "poi-square",
    "field": "description",
    "hash": "4f8de71923c40beaad3475578d8e866db6253dd6c89b4bb6fcae15c6c36ae7f2",
    "value": "Fictional outdoor meeting place"
  },
  {
    "table": "points_of_interest",
    "id": "poi-cafe",
    "field": "name",
    "hash": "46a7eb737c10f890f5a1657208f56528625c7c13309c07a6a9fde639fe085d23",
    "value": "Cafeteria"
  },
  {
    "table": "points_of_interest",
    "id": "poi-cafe",
    "field": "description",
    "hash": "a55780c3025e10e32297d464d75cb03016ca5a5a8143037270b65958e10c6270",
    "value": "Fictional place"
  },
  {
    "table": "points_of_interest",
    "id": "poi-parking-w",
    "field": "name",
    "hash": "526375fef4f375b020a1c731b3a08eeac39d4fcf7f2827abe1c7968c8fe51898",
    "value": "West parking"
  },
  {
    "table": "points_of_interest",
    "id": "poi-parking-w",
    "field": "description",
    "hash": "21ecf8da08fe9703bba67702507e0638be77f7da38d71ffa86b5c0066c8f962f",
    "value": "Fictional driving-to-walking transition"
  },
  {
    "table": "points_of_interest",
    "id": "poi-parking-e",
    "field": "name",
    "hash": "98d803de4f351406875d4484453047c355783d8e0a280a4db665c7d956834fa8",
    "value": "East parking"
  },
  {
    "table": "points_of_interest",
    "id": "poi-parking-e",
    "field": "description",
    "hash": "21ecf8da08fe9703bba67702507e0638be77f7da38d71ffa86b5c0066c8f962f",
    "value": "Fictional driving-to-walking transition"
  },
  {
    "table": "points_of_interest",
    "id": "poi-a204",
    "field": "name",
    "hash": "274a9b45b5e7ad7bc910ca0adeec8c4da6f9203e7c3f01a6b3b1ee8b28777811",
    "value": "Room A204"
  },
  {
    "table": "points_of_interest",
    "id": "poi-a204",
    "field": "description",
    "hash": "9f3ae4755293c42c6921661d9780185d5dec155c52c919b58f57873231974051",
    "value": "Fictional room on the second floor"
  },
  {
    "table": "points_of_interest",
    "id": "poi-library",
    "field": "name",
    "hash": "6f11e2f8f14e427090e98996fd67fb220d0122099017a0aac930e552cd52d156",
    "value": "Boreal Library"
  },
  {
    "table": "points_of_interest",
    "id": "poi-library",
    "field": "description",
    "hash": "224a669c7e540579118dde109e653ecbc8c4751b53827b313950d998f943e7bf",
    "value": "Fictional library"
  }
];

export async function up(db) {
  for (const { table, id, field, hash, value } of translations) {
    const row = await db(table).where({ id }).first(field);
    if (typeof row?.[field] === 'string' && createHash('sha256').update(row[field]).digest('hex') === hash) {
      await db(table).where({ id, [field]: row[field] }).update({ [field]: value });
    }
  }
  const points = translations.filter(t => t.table === 'points_of_interest' && t.field === 'name');
  for (const point of points) {
    for (const meeting of await db('meetings').where({ point_id: point.id })) {
      if (createHash('sha256').update(meeting.place_name).digest('hex') === point.hash) await db('meetings').where({ id: meeting.id, place_name: meeting.place_name }).update({ place_name: point.value });
    }
  }
}

// English content remains English on rollback; identities and user data are unchanged.
export async function down() {}
