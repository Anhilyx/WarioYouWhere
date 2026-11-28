# WarioYouWhere

A collaborative mobility application for the Master 2 IoT **Mobility in Smart Cities** project: one global group, persistent browser identities, shared campus data, multimodal routes, earliest-meeting optimization, and live arrival estimates.

## Install and run

Requirements: **Node.js 22.12 or later in the Node 22 series**, npm, and a recent browser. SQLite is embedded. The required major version is recorded in `.nvmrc`. This checkout has been verified with Node 22.12 and Microsoft Edge on Windows.

```bash
npm install
npm run dev
```

- Frontend: **http://localhost:8080**
- Backend: **http://localhost:3000**

Startup applies migrations and inserts the bundled STGI/OpenStreetMap dataset if no campus exists. Later starts preserve data. The database is `backend/data/mobility.sqlite`, excluded from Git. Ctrl+C stops both servers.

On PowerShell, use `npm.cmd` if execution policy blocks `npm.ps1`. Install and run with **Node 22**: SQLite uses a native addon. If `better-sqlite3` reports a `NODE_MODULE_VERSION` mismatch, run `npm rebuild better-sqlite3` with Node 22 active, then restart the app. On Windows with the system installation, `& 'C:\Program Files\nodejs\npm.cmd' rebuild better-sqlite3` uses that installation. Unsupported platforms may require native build tools.

Defaults work without an environment file. Copy `.env.example` to root `.env` to customize settings. Both apps read root configuration; only explicitly public frontend variables reach the browser.

## One-click launching in IntelliJ IDEA

Shared npm configurations are in [`.run/`](.run). Open the repository root, install dependencies once, select **WarioYouWhere** in the run toolbar, and click **Run**.

| Configuration | Action |
| --- | --- |
| WarioYouWhere | Start backend and frontend together |
| WarioYouWhere Backend | Start only the backend |
| WarioYouWhere Frontend | Start only the frontend |
| WarioYouWhere Tests | Run backend and frontend tests |
| WarioYouWhere Build | Build the frontend for production |
| WarioYouWhere Database Migrate | Apply database migrations |

Configurations use the project Node interpreter and portable `$PROJECT_DIR$` paths. In **Settings → Languages & Frameworks → JavaScript Runtime**, select **Node 22** (on this Windows machine, `C:\Program Files\nodejs\node.exe`) and use it for installation too. If configurations are missing, reload files from disk and enable JavaScript/Node.js support. See [JetBrains npm configuration documentation](https://www.jetbrains.com/help/idea/run-debug-configuration-npm.html).

Use the combined configuration alone, or the two individual servers together. Duplicate servers compete for ports 3000/8080. Stop development servers before end-to-end tests.

## Try it with several participants

1. Open two browsers or separate profiles. Private windows provide independent temporary identities; normal profiles are needed to verify persistence after closing.
2. Choose a nickname and save it. Tabs from one profile count as one participant.
3. Click **On the map**, then any position. Routing connects it to the nearest suitable road/path, even between junctions.
4. Choose **Walking** or **Driving + walking**, and immediate or deferred availability. Availability means earliest departure.
5. Click **Find the best meeting place**. Every connected participant must supply a recent usable position; nobody is silently excluded.
6. Review routes and confirm. Confirmation recalculates using current server data. A new meeting archives the previous one.
7. Move manual positions or enable GPS. Confirm **I have parked**, **I am inside the building**, and **I have arrived** when appropriate.
8. Close and reopen the browser. Identity and nickname persist; position must be set again.

The initial map is **UMLP / UFR STGI, Portes du Jura, Montbéliard**. It contains only Building A (secretariats) and Building B as map markers, the surrounding OpenStreetMap roads/footways, and the documented room names A1, B1, B2 and B3. B1 is a restricted laboratory on the second floor and is not a meeting candidate. Room instructions and indoor times remain to be verified on site. Sources and limits are in [the geographic dataset documentation](backend/datasets/README.md).

## Shared places and campus editing

`/` contains positioning, transport, individual routes, and meeting controls. `/admin` contains all map editing tools and needs no login. Visible tooltips appear on hover and keyboard focus for buttons, navigation links, popup actions, and map controls; icon buttons also have accessible names.

**Add a place** selects coordinates and opens a form. Places are global, editable, and deletable. Enable **Allow meetings** to include one as a candidate.

**Manage campus** exposes campuses, building markers, floors, rooms, nodes, and connections:

1. Select **Add building**, then click the map to place its icon. The marker menu offers only edit and delete actions. Editing opens a building manager with separate **Building**, **Floors**, and **Rooms** tabs; floor and room records are never edited directly from the map.
2. In the manager, add any number of floors, including negative levels, then rooms. A building may have no floors or rooms. Enabling a room automatically creates a linked meeting POI; disabling it disables linked meeting POIs.
3. Set the indoor directions and estimated duration on each room. They are added after the outdoor route to the building icon; indoor GPS and door-specific routing are not used.
4. A linked POI references a room and inherits the building marker as its destination. Outdoor POIs need latitude/longitude.

Deletion asks for confirmation. Remove routes attached to a building before deleting it. Building deletion cascades to floors, rooms, directions, and linked POIs. Changing a floor or room parent is rejected; recreate it under its new parent.

Building locations are editable map coordinates. Graph paths and graph-cost JSON can be edited directly; ordinary properties use fields/selectors.

## Graph, routing, and optimization

Edges store meters, seconds per mode (`{"walk":75,"car":15}`), LineString geometry, and directionality. Modes must match both endpoint nodes. Geometry endpoints must match their nodes. Distance is checked against line length, allowing 5% or 5 m tolerance.

To add campus passages, visit `/admin` and choose **Add route**, or **Manage campus → Network connections → Draw on the map**. Select Walking, Driving, or both. Each endpoint must touch a compatible road (within 3 m) or a building marker. Detached endpoints are rejected transactionally. Road endpoints create junctions and split existing edges while preserving their costs and direction. Building endpoints connect directly to the marker. Separate coincident OSM walking/driving edges can support a combined route. **Connect nodes** remains available for manual data entry.

The network is visible by default in `/admin`. Click a route for **Edit route** or **Delete route**. **Edit paths** lets you move an interior vertex; the save form opens afterward. Endpoints remain anchored to their junctions. Changes invalidate the routing index once. Escape or right-click cancels drawing/editing; Ctrl+Z removes the last drawn vertex or restores an unsaved path edit. Gray dotted lines connect free positions to the network; they are access guidance, not surveyed paths or permanent graph edges.

The graph expands into `(node, mode)` states. Walking edges connect walking states; road edges connect driving states. Parking nodes allowing both modes add directed **driving → walking** transitions with `transition_seconds`. Walking participants cannot acquire arbitrary cars. Destinations are reached on foot, including after parking.

`backend/src/algorithms/dijkstra.js` runs Dijkstra on demand for each requested source in O((V + E) log V), caching its costs and predecessors. Further lookups from that source are O(1); path reconstruction follows the cached predecessor tree. Directed/parallel edges, unreachable destinations, and distinct mode costs are supported.

Each node/edge mutation increments `graph_metadata.version` transactionally, invalidates the routing index and its cached source searches. Presence, positions, availability, and POIs do not trigger Dijkstra searches. Invalidation during loading is handled. Default limit: 400 physical nodes, at most 800 mode states. All graph edits must use the API; direct SQL graph edits require a restart.

Positions project onto the closest compatible **polyline**, not only onto junctions. Partial edge costs, one-way direction, direct travel between positions on the same edge, and access at both ends are included. Virtual endpoints reuse cached Dijkstra costs without changing the graph vertices. Gray access segments use `ACCESS_WALK_SPEED_MPS` (1.35 m/s) and contribute to meeting times; they do not establish obstacle-free access through fields or buildings.

The offline dataset covers the campus and nearby streets. `OFFLINE_ACCESS_MAX_METERS` (5000 m by default) bounds the walking connector from a free position to its nearest compatible road, while preventing long straight lines from being presented as regional routes. Use hybrid routing for locations outside the downloaded area. This replaces the former 35 m node restriction; positions themselves can be set anywhere.

Room routing ends at the building marker and adds that room's configured indoor duration. Optimization compares only allowed POIs reachable by every connected participant:

```text
departure(i) = max(now, available_at(i))
arrival(i,p) = departure(i) + travel(i,p)
meeting(p) = max_i arrival(i,p)
```

It minimizes meeting time, then total travel time. Complete ties retain the first POI by identifier. Local routes are reconstructed after selection. Participants joining after confirmation enter the global group and the next calculation; the confirmed participant list stays fixed.

## External routing with Valhalla

Hybrid routing is enabled by default. It uses the public Valhalla demo at `https://valhalla1.openstreetmap.de` for regional routes such as Belfort–Montbeliard, then follows the local graph and editable campus paths. Driving routes consider campus parking and add the configured parking time before walking. Starts already inside the campus use the local network.

Hybrid requests send participant and routing-point coordinates to the Valhalla service. The public demo is provided on a fair-use basis and may be rate-limited or unavailable; for sustained or production use, provide a self-hosted Valhalla endpoint with OpenStreetMap coverage by setting `VALHALLA_URL`. Requests identify the application with `X-Client-Id: WarioYouWhere`. `HYBRID_GATEWAY_LIMIT` bounds campus access/parking comparisons. The campus boundary defines where routes switch to the editable local network.

Set `ROUTING_PROVIDER=local` to use only the bundled campus graph, or `ROUTING_PROVIDER=valhalla` for direct external routing without campus-path integration. Hybrid driving-to-walking routes require at least one configured parking node that allows both modes.

Returned geometry and English maneuvers are displayed; room instructions come from the database. Failures return explicit errors. Network calls per candidate/parking suit small groups; larger deployments need matrix APIs, caching, and rate limits. Durations do not predict live traffic.

References: [Valhalla API](https://valhalla.github.io/valhalla/api/route/api-reference/), [Knex migrations](https://knexjs.org/guide/migrations), [Socket.IO CORS](https://socket.io/docs/v4/handling-cors/).

## Identity, presence, and tracking

The server issues a 256-bit opaque token and stores only its SHA-256. The cookie is HttpOnly, SameSite=Lax, renewed on visits, with configurable 3650-day server lifetime. Browsers may cap cookies or erase data; identity cannot survive browser-data deletion. No login is required.

Socket.IO validates the same cookie. One browser profile corresponds to one identity regardless of tab count. Presence and last position are in memory and disappear after the last disconnect. Heartbeats detect disconnection; clients reconnect and retransmit only usable positions.

REST mutations/socket events are validated server-side with Zod, reference/coordinate/mode checks, and payload limits. Same-origin requests and configured `FRONTEND_ORIGIN` values are accepted; other websites are rejected. POST/PATCH require JSON. GPS is limited to four updates per second per socket. Popups insert user content as text.

The database stores identities, availability, places, meetings, and participant durations/times: **no GPS history, departure coordinates, or participant route geometry**. Active routes/progress remain in memory. After restart, meeting times are restored; routes update when positions arrive and indoor progress must be reconfirmed.

Tracking reuses matrices. The confirmed meeting time stays fixed. Tolerance is at least `TRACKING_TOLERANCE_SECONDS` (120 s) and can increase with GPS uncertainty. Any fresh GPS fix is used, including low-accuracy fixes. Missing or stale (60 s) positions produce explicit status.

Manual positions are fixed declarations refreshed by a 20-second heartbeat; change them to simulate movement. GPS uses `watchPosition` without reclassifying old measurements as fresh. Suspended pages may stop reporting; background tracking is not promised. Indoor timing starts when the participant marks that they reached the building; arrival is manually confirmed.

## Local-network and phone testing

Settings are listed in `.env.example`. `FRONTEND_ORIGIN` accepts comma-separated origins:

```dotenv
HOST=0.0.0.0
FRONTEND_ORIGIN=http://localhost:8080,http://192.168.1.20:8080
```

Vite proxies API/WebSockets; a phone needs access only to port 8080. Allow it in the firewall if needed. GPS requires a secure context: localhost is accepted, but HTTP LAN addresses are not. Phone GPS needs trusted HTTPS with WebSocket proxying and its authorized origin; manual positions work over HTTP. Set `COOKIE_SECURE=true` for HTTPS deployment.

OpenStreetMap tiles and Google fonts need Internet. Without it, markers, geometry, local calculations, and system fonts still work on a plain background. Choose suitable hosted/self-hosted tiles for sustained deployment.

## Database

```bash
npm run db:migrate
npm run db:seed
npm run db:rollback
```

Seeding preserves an existing campus. Choose a new SQLite filename in `.env` for a fresh demo. Rollback is intended for backed-up test databases; schema rollback may remove data.

Migration `004_montbeliard_campus.js` adds STGI to existing demo databases while preserving profiles, sessions, custom places, and earlier graph data. Fresh databases seed STGI only. Migration `003_english_demo_content.js` upgrades unchanged legacy demo text and meeting-place snapshots to English. Hash matching preserves edited content. It preserves identities/session tokens and graph versions. User-written names/directions retain their content; rollback does not restore old-language demo text. Database/cookie names remain stable to preserve existing data and identity.

`MONTBELIARD_ONLY=true` is the default: the catalog and routing graph are restricted to the Montbéliard area (47.46–47.55 N, 6.74–6.87 E). New outdoor places/buildings must be in this area; participant positions remain unrestricted. Set it to `false` when replacing the campus for another city. Migrations `007`–`010` curate the two STGI buildings and remove the fictional Paris seed while preserving browser identities.

Migration 005 now adds its SQLite reference inline: rebuilding a populated node table previously triggered cascading deletion of graph edges. Migration `006_restore_empty_demo_network.js` restores the bundled roads only when an installed STGI network has no edges, preserving existing edited networks. Upgrade/rollback regression tests run against a populated graph, including custom costs and profiles.

### Generated files

`npm run clean` removes generated test databases, screenshots, reports, and temporary OSM import files. It preserves `backend/data/mobility.sqlite`, profiles, and the committed geographic dataset. E2E output is consolidated under `.cache/testing`; its temporary database is deleted after each run. E2E servers use ports 8180/3100 to leave the normal 8080/3000 application available.

Tables: `users`, `user_sessions`, `campuses`, `buildings`, `building_entrances`, `floors`, `rooms`, `indoor_directions`, `points_of_interest`, `graph_nodes`, `graph_edges`, `graph_metadata`, `meetings`, `meeting_participants`. Migration 011 adds direct building coordinates and room-owned instructions; the public catalog no longer returns building outlines or doors. Legacy geometry and entrance rows remain in existing databases to preserve source data and rollback options.

Times are epoch milliseconds stored as doubles. Coordinates/durations are numeric; geometry/cost JSON is serialized by repositories into text columns. SQLite PRAGMA statements stay in configuration, outside business services.

### Switch to MySQL

Create an empty `utf8mb4` database:

```dotenv
DB_CLIENT=mysql2
MYSQL_HOST=your-server
MYSQL_PORT=3306
MYSQL_DATABASE=mobility
MYSQL_USER=mobility
MYSQL_PASSWORD=...
AUTO_MIGRATE=true
SEED_DEMO=false
```

Apply migrations and start the app. mysql2 is included; services use Knex instead of SQLite-specific SQL. Configure remote TLS as appropriate. Changing engines does not copy SQLite data: export/import tables in dependency order, preserving identifiers and session hashes. SQLite migrations were executed; MySQL schema compilation was tested without a remote MySQL server.

## Verification and deployment

```bash
npm test
npm run test:e2e
npm run build
npm audit
```

Unit/integration tests cover known graph costs, SQLite fixtures, real local REST/Socket.IO connections, MySQL schema compilation, and the Valhalla contract against a controlled HTTP test server. This does not replace testing a real OSM engine.

Latest local verification: **46 unit/integration tests passed**, **4 Edge scenarios passed**, and the production build passed. A further browser check hovers every visible button on both pages and the map zoom control. The restored application database also passed a two-participant meeting calculation. Migration regression tests preserve populated graph edges, custom costs, and profiles.

Playwright starts both servers with a separate `backend/data/e2e-<pid>.sqlite`. Stop other servers first. Windows uses installed Edge; elsewhere run `npx playwright install chromium`. `PLAYWRIGHT_CHANNEL` selects an installed channel. Tests cover profiles, identity, positions, availability, sharing, meetings, reconnection, building markers, modal floor/room editing, indoor directions, off-network access, and drawing/editing campus paths. Screenshots are in `.cache/testing/screenshots/`; failure traces are in `.cache/testing/results/`.

Build output is `frontend/dist`. `npm start` serves it from the backend on 3000; expose production on 8080 with a proxy serving the build and forwarding API/WebSockets to 3000. Leaflet-Geoman may emit a nonfatal upstream CSS source-map warning.

Keep one backend process while presence, active routes, and matrices live in memory. Multiple instances need shared Socket.IO/presence storage and coordinated graph/meeting updates. Use HTTPS, secure cookies, backups, and verified campus paths.

## Repository and development phases

```text
.run/                   Shared IntelliJ IDEA configurations
backend/
  migrations/           Portable Knex schema/data upgrades
  seeds/                Non-destructive STGI dataset installation
  src/
    config/             Environment, database adapter, CLI
    routes/             REST API
    controllers/        Catalog handlers
    repositories/       Persistence/serialization
    services/           Sessions, presence, catalog, routes, meetings
    algorithms/         Dijkstra, multimodal graph, minimax
    middleware/         Validation/errors
    sockets/            Real-time authentication/events
  tests/                Unit/integration tests
frontend/src/           Vue components, Pinia stores, services, composables
e2e/                    Browser tests
docs/PHASES.md          Implementation and validation by phase
```

See [the phase report](docs/PHASES.md) for implementation, commands, verification, and limits.
