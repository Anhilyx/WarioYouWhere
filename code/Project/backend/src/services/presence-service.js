// GPS data exists ONLY in this map. Last tab disconnected => position removed.
export class PresenceService {
  constructor() { this.entries = new Map(); }
  connect(user, socketId) {
    let entry = this.entries.get(user.id);
    if (!entry) { entry = { ...user, sockets: new Set(), position: null }; this.entries.set(user.id, entry); }
    entry.sockets.add(socketId);
  }
  disconnect(userId, socketId) {
    const entry = this.entries.get(userId);
    if (!entry) return;
    entry.sockets.delete(socketId);
    if (!entry.sockets.size) this.entries.delete(userId);
  }
  updateProfile(user) { const entry = this.entries.get(user.id); if (entry) Object.assign(entry, user); }
  updatePosition(userId, position) {
    const entry = this.entries.get(userId);
    if (entry && (!entry.position?.timestamp || !position.timestamp || position.timestamp >= entry.position.timestamp)) entry.position = { ...position, updated_at: Date.now() };
  }
  heartbeat(userId) { const entry = this.entries.get(userId); if (entry?.position?.source === 'manual') entry.position.updated_at = Date.now(); }
  online() { return [...this.entries.values()].map(({ sockets, ...entry }) => ({ ...entry, tabs: sockets.size })); }
  get(userId) { return this.online().find(u => u.id === userId); }
}
