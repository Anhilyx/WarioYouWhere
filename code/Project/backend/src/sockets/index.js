import { positionSchema, profileSchema, progressSchema, heartbeatSchema } from '../middleware/validation.js';
export function registerSockets(io, services) {
  const { sessions, presence, meetings, broadcast, config } = services;
  io.use(async (socket, next) => {
    try { const identity = await sessions.find(socket.request.headers.cookie); if (!identity) return next(new Error('Session is missing.')); socket.data.user = identity.user; next(); } catch { next(new Error('Session is unavailable.')); }
  });
  io.on('connection', socket => {
    const user = socket.data.user;
    presence.connect(user, socket.id); broadcast('presence:changed', presence.online());
    meetings.track(user.id).catch(console.error);
    const handle = (event, schema, fn, minDelay = 0) => {
      let last = 0;
      socket.on(event, async (payload, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          if (Date.now() - last < minDelay) return reply({ ok: false, error: 'Updates are too frequent.' });
          const data = schema.parse(payload); last = Date.now();
          await fn(data); reply({ ok: true });
        } catch (error) { reply({ ok: false, error: error.issues ? 'Invalid data.' : error.message }); }
      });
    };
    handle('position:update', positionSchema, async data => {
      const now = Date.now();
      if (data.timestamp != null && (data.timestamp > now + 10000 || (data.source === 'gps' && data.timestamp < now - config.staleSeconds * 1000))) throw new Error('The GPS position is too old or the clock is invalid.');
      data.timestamp ??= now;
      presence.updatePosition(user.id, data); broadcast('presence:changed', presence.online());
      await meetings.track(user.id);
    }, 250);
    handle('position:heartbeat', heartbeatSchema, async () => { presence.heartbeat(user.id); broadcast('presence:changed', presence.online()); }, 1000);
    handle('availability:update', profileSchema, async data => { await services.updateUser(user, data); }, 250);
    handle('meeting:progress', progressSchema, data => meetings.updateProgress(user.id, data), 250);
    socket.on('disconnect', () => { presence.disconnect(user.id, socket.id); broadcast('presence:changed', presence.online()); meetings.track(user.id).catch(console.error); });
  });
}
