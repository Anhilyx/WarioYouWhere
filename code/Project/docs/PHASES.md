# WarioYouWhere — development phase report

> **Current model:** buildings are map markers positioned by latitude and longitude. Shape and entrance editing has been retired; building, floor, and room data is managed through the building editor. Room routes end at the building marker and use room-level text directions. The phase notes below retain implementation history, including earlier designs that have since changed.

Implementation progressed from infrastructure to geography, routing, optimization, and tracking. The results below describe local verification; no remote MySQL or real Valhalla engine was deployed.

## Phase 1 — Infrastructure

**Implemented:** npm workspaces, concurrent ports 3000/8080, SQLite/Knex migrations, root environment configuration, Express, Socket.IO, opaque HttpOnly browser identity, editable nickname, deduplicated presence, Vue/Leaflet map, and opt-in geolocation.

**Main files:** `package.json`, `.env.example`, `backend/migrations/001_initial.js`, `backend/src/config/`, `services/session-service.js`, `services/presence-service.js`, `app.js`, `sockets/index.js`, `frontend/vite.config.js`, `stores/mobility.js`, `components/MobilityMap.vue`, `composables/useGeolocation.js`.

**Commands:** `npm install`, `npm run db:migrate`, `npm run dev`, `npm test`.

**Verification:** SQLite migrations; session hashing, persistent cookies, nicknames, two profiles, multiple tabs, last disconnect, transport reconnection, origin restrictions, and server validation. Browser tests verify reload/context restoration and tab deduplication.

**Limits:** memory presence/positions reset with the backend; browsers can erase/cap cookies; phone GPS over LAN requires HTTPS. Multiple backend instances need shared presence.

## Phase 2 — Geographic data

**Implemented:** shared CRUD for campuses, Polygon/MultiPolygon buildings, entrances, floors, rooms, indoor directions, and POIs; polygon drawing/editing; linked destinations without indoor GPS; automatic room POIs; real-time propagation; parent constraints/cascades; non-destructive fictional seed.

**Main files:** `backend/seeds/001_demo.js`, `repositories/catalog-repository.js`, `services/catalog-service.js`, `controllers/catalog-controller.js`, `middleware/validation.js`, `routes/api.js`, `frontend/src/components/CatalogManager.vue`, `MobilityMap.vue`.

**Commands:** `npm run db:seed`, `npm run dev`, `npm test`, `npm run test:e2e`.

**Verification:** CRUD/sharing, rejection of cross-building indoor directions, room/POI synchronization, and cascades. Browser tests draw/save a building and create an entrance, floor, room, and direction before requesting a route.

**Limits:** fictional overlays do not establish real access. Creating a destination does not create network connections. Indoor directions depend on entered data.

## Phase 3 — Graph and routes

**Implemented:** graph CRUD; geometry/distance/mode validation; directed multimodal graph with parking transitions; lazy Dijkstra searches cached per source; predecessors/reconstruction; O(1) repeated cost lookup; versioned cache/invalidation; local/Valhalla abstraction; segmented routes; entrance selection by outdoor + indoor time.

**Main files:** `algorithms/dijkstra.js`, `multimodal-graph.js`, `geo.js`, `repositories/graph-repository.js`, `services/graph-service.js`, `routing-service.js`, `frontend/src/components/MobilityMap.vue`.

**Commands:** `npm test`, `npm run dev`, `npm run build`.

**Verification:** A → B → C → D with exact 2 + 3 + 4 minute costs/predecessors; reconstruction, unreachable/one-way/parallel edges, reversed geometry, modes/transitions; farther but faster entrance; cache reuse/invalidation, including during loading; serialized graph mutations. Controlled Valhalla HTTP tests cover auto/pedestrian profiles, parking choice/time, polyline6, and explicit service errors.

**Limits:** the local network has bounded coverage and graph size (`GRAPH_MAX_NODES`). Free positions connect to its polylines with visual access segments. Valhalla needs an external service and map data.

## Phase 4 — Optimization

**Implemented:** one connected group, availability as earliest departure, minimax arrival followed by total travel, eligible/reachable POIs, rejection of missing positions, route reconstruction after selection, preview/recalculation on confirmation, persistent meeting times without GPS.

**Main files:** `algorithms/meeting-optimizer.js`, `services/meeting-service.js`, `repositories/meeting-repository.js`, `frontend/src/components/MeetingResult.vue`, `App.vue`.

**Commands:** `npm test`, `npm run test:e2e`, `npm run dev`.

**Verification:** 50-minute deferred departure + 10-minute route = meeting in 60 minutes; ties; past availability; inaccessible candidates; two REST/Socket.IO participants; individual times/routes; shared confirmation across browser profiles.

**Limits:** people joining after confirmation enter the next calculation. Current positions/availability/data can change the result between preview and confirmation.

## Phase 5 — Real-time tracking

**Implemented:** temporary positions; remaining routes without rebuilding matrices; fixed confirmed meeting time; early/late detection with GPS tolerance; offline/stale/imprecise/unreachable statuses; parking/entrance/arrival confirmation; indoor timing and meeting restoration.

**Main files:** `services/presence-service.js`, `meeting-service.js`, `sockets/index.js`, `frontend/src/stores/mobility.js`, `composables/useGeolocation.js`, `components/MeetingResult.vue`.

**Commands:** `npm test`, `npm run test:e2e`, `npm run dev`.

**Verification:** early/late tolerance; GPS updates without new Dijkstra searches; arrival progress; absence of persistent GPS columns/history; imprecise positions rejected; arrival confirmation propagated in browser tests.

**Limits:** foreground reporting only; manual positions are declarations; last position disappears on final disconnect. Indoor progress is temporary and confirmed by the user, never inferred from GPS.

## English interface and IntelliJ IDEA launch configurations

**Implemented:** WarioYouWhere branding, English interface/errors/logs/comments/test descriptions/demo data/documentation, English time formatting and Valhalla maneuvers, shared npm configurations in `.run/`, and migration `003_english_demo_content.js` for unchanged legacy demo content. User edits, identities, session tokens, and graph versions are preserved.

**Commands:** `npm run db:migrate`, `npm test`, `npm run test:e2e`, `npm run build`. In IDEA, select **WarioYouWhere** and click Run. Install and execute with the same Node version; rebuild better-sqlite3 after switching.

**Verification:** 29 backend and 3 frontend tests passed from the IDEA Tests configuration, including translation, preservation, and repeat migration execution. Both Edge browser scenarios passed. The IDEA Build configuration finished with exit code 0. Six shared configurations are recognized; the combined launch starts both servers. The development proxy uses IPv4 loopback to match the backend binding under Node 22.

**Limits:** user-written names, nicknames, and directions retain their original content. Operating-system/browser-native messages follow their own language settings.

## Free positions and the Montbéliard campus

**Implemented:** reduced interface text; an OpenStreetMap dataset around UMLP / UFR STGI; projection onto road and path segments with partial travel costs; dotted walking connectors from free positions; automatic junctions when drawing campus paths; vertex editing with recalculated geometry, distance, and duration; hybrid routing through Valhalla and the editable campus network. Participant movements reuse cached Dijkstra searches. Graph edits invalidate them once.

**Main files:** `algorithms/network-access.js`, `services/routing-service.js`, `services/hybrid-routing-provider.js`, `services/graph-connections.js`, `datasets/umlp-montbeliard.json`, `migrations/004_montbeliard_campus.js`, `frontend/src/components/MobilityMap.vue`.

**Commands:** `npm run db:migrate`, `npm test`, `npm run test:e2e`, `npm run build`. The existing IDEA configurations remain available.

**Verification:** 37 backend and 3 frontend tests passed; all 3 Edge scenarios passed, including drawing and editing a campus path. Production build passed from IDEA. The campus migration was applied to the local database without replacing existing data.

**Limits:** the bundled road network covers a limited area around STGI. Routing beyond it requires a configured Valhalla server. Access connectors represent a direction to the network, not a surveyed pedestrian passage. No campus rooms or indoor directions are invented. Existing shared data is preserved when installing the new dataset.

## Navigation and administration separation

**Implemented:** navigation at `/`; editing at `/admin` without login; button tooltips; per-building left-click actions and isolated shape editing; walking/driving/combined route creation with connected endpoints; building access links and rejection of edits/deletion that would strand attached roads; Montbeliard-only catalog/graph filtering; consolidated disposable E2E files and `npm run clean`.

**Main files:** `frontend/src/App.vue`, `components/MobilityMap.vue`, `components/CatalogManager.vue`, `services/tooltips.js`, `backend/src/repositories/montbeliard-repository.js`, `services/graph-connections.js`, `migrations/005_route_building_links.js`, `scripts/clean-generated.js`, `scripts/run-e2e.js`.

**Commands:** `npm run db:migrate`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run clean`.

**Verification:** 41 backend + 3 frontend tests; 4 Edge scenarios including editing a single building while another remains unchanged; production build. Migration 005 applied to the application database. Legacy generated files cleaned; the application database and browser profiles retained.

**Limits:** the admin page has no authentication by request. Routes must first be removed before deleting an attached building. Legacy Paris content is retained in storage and excluded by geographic scope.

## Populated SQLite migration repair and visible tooltips

**Fixed:** the former migration 005 table rebuild deleted referencing edges when run on a populated SQLite database. It now uses SQLite's inline nullable reference; upgrade and rollback preserve existing roads. Migration 006 recovered the empty local STGI network (573 edges), without replacing an existing edited network. Tooltips now render visibly on hover/focus and cover map controls, popup actions, links, and buttons.

**Verification:** 43 backend + 3 frontend tests; 4 Edge scenarios; a further scenario hovers all visible buttons on both navigation/admin pages and the map zoom control. Production build passed. Meeting calculation against the recovered application database succeeded with two free positions.

## Origin validation correction

The origin validation subsequently received a regression fix: requests from the application's own host are accepted for loopback aliases, LAN addresses, and the production static site. Other website origins remain rejected. All 42 unit/integration tests passed; a live Edge session at `127.0.0.1:8080` connected, shared a free position, and received a successful meeting calculation for three participants.

## Original implementation validation

| Command | Result |
| --- | --- |
| `npm.cmd install` | Dependencies installed and lockfile created |
| `npm.cmd run db:migrate` | SQLite schema applied |
| `npm.cmd run db:seed` | Fictional campus inserted |
| `npm.cmd test` | 28 backend + 3 frontend tests passed |
| `npm.cmd run test:e2e` | 2 Edge scenarios passed; desktop/mobile screenshots |
| `npm.cmd run build` | Production build generated |
| `npm.cmd audit` | No vulnerabilities detected at verification time |

MySQL: schema compilation tested, remote server connection untested. Valhalla: HTTP adapter contract tested, no real routing engine deployed. Hardware GPS: access/errors implemented, no physical phone journey performed during validation.
