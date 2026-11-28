import { z } from 'zod';
const id = z.string().min(1).max(36).regex(/^[a-zA-Z0-9_-]+$/);
const name = z.string().trim().min(1).max(120);
const description = z.string().max(10000).default('');
const lat = z.number().min(-90).max(90), lng = z.number().min(-180).max(180);
const coordinate = z.tuple([lng, lat]);
const ring = z.array(coordinate).min(4).max(1000).refine(r => r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1], 'The polygon must be closed.');
const polygonCoordinates = z.array(ring).min(1).max(20);
const polygon = z.discriminatedUnion('type', [z.object({ type: z.literal('Polygon'), coordinates: polygonCoordinates }).strict(), z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygonCoordinates).min(1).max(20) }).strict()]);
const modes = z.array(z.enum(['walk', 'car'])).min(1).max(2).refine(v => new Set(v).size === v.length);
const optionalId = id.nullable().default(null);
export const schemas = {
  campuses: z.object({ name, description, boundary: polygon.nullable().default(null), is_demo: z.boolean().default(false) }).strict(),
  buildings: z.object({ campus_id: id, name, description, lat, lng }).strict(),
  floors: z.object({ building_id: id, level: z.number().int().min(-20).max(200), name: z.string().max(120).default('') }).strict(),
  rooms: z.object({ floor_id: id, name, description, is_meeting_place: z.boolean().default(false), instructions: z.string().max(10000).default(''), duration_seconds: z.number().nonnegative().max(86400).default(0) }).strict(),
  points_of_interest: z.object({ name, description, category: z.enum(['home', 'library', 'cafe', 'parking', 'room', 'meeting', 'other']), lat: lat.nullable().default(null), lng: lng.nullable().default(null), is_meeting_place: z.boolean().default(false), room_id: optionalId, node_id: optionalId }).strict().superRefine((v, ctx) => {
    if (!v.room_id && (v.lat === null || v.lng === null)) ctx.addIssue({ code: 'custom', message: 'Coordinates are required for an outdoor place.' });
    if (v.room_id && (v.node_id || v.lat !== null || v.lng !== null)) ctx.addIssue({ code: 'custom', message: 'A linked room inherits its building marker: remove the coordinates and node.' });
  }),
  graph_nodes: z.object({ name, lat, lng, kind: z.enum(['road', 'path', 'parking']), modes, building_id: optionalId, transition_seconds: z.number().nonnegative().max(3600).default(120) }).strict(),
  graph_edges: z.object({ source: id, target: id, distance_meters: z.number().positive().max(1000000), costs: z.object({ walk: z.number().positive().max(86400).optional(), car: z.number().positive().max(86400).optional() }).strict().refine(v => Object.keys(v).length > 0, 'At least one transport mode is required.'), geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(coordinate).min(2).max(10000) }).strict(), directed: z.boolean().default(false) }).strict().refine(v => v.source !== v.target, 'The endpoints must be different.'),
};
export const profileSchema = z.object({ nickname: z.string().trim().min(1).max(60).optional(), mode: z.enum(['walk', 'car']).optional(), available_at: z.number().min(0).max(8640000000000000).nullable().optional() }).strict().refine(v => Object.keys(v).length > 0, 'The update is empty.');
export const connectionSchema = z.object(Object.fromEntries(Object.entries(schemas.graph_edges.shape).filter(([key]) => !['source', 'target'].includes(key)))).strict();
export const positionSchema = z.object({ lat, lng, accuracy: z.number().nonnegative().max(100000).default(0), source: z.enum(['gps', 'manual']), timestamp: z.number().nonnegative().optional() }).strict();
export const routeSchema = z.object({ point_id: id.optional(), building_id: id.optional(), room_id: id.optional(), mode: z.enum(['walk', 'car']).optional(), start: z.object({ lat, lng }).strict().optional() }).strict().refine(v => [v.point_id, v.building_id, v.room_id].filter(Boolean).length === 1, 'Choose a place, building, or room.');
export const progressSchema = z.object({ meeting_id: id, state: z.enum(['outdoor', 'walking', 'indoor', 'arrived']) }).strict();
export const heartbeatSchema = z.object({}).strict();
export function httpError(status, message, details) { return Object.assign(new Error(message), { status, details }); }
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof z.ZodError) return res.status(400).json({ error: 'Invalid data.', details: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
  if (/SQLITE_CONSTRAINT|ER_NO_REFERENCED|ER_ROW_IS_REFERENCED|ER_DUP_ENTRY/.test(error.code || '')) return res.status(409).json({ error: 'Relational constraint: missing reference, duplicate record, or object still in use.' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Server error. Check the backend logs.' : error.message, ...(error.details ? { details: error.details } : {}) });
}
