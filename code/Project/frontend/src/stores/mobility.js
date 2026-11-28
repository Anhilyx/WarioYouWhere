import { defineStore } from 'pinia';
import { io } from 'socket.io-client';
import { api } from '../services/api.js';
const emptyCatalog = () => ({
  campuses: [],
  buildings: [],
  floors: [],
  rooms: [],
  points_of_interest: [],
});
let socket, heartbeat;

export const useMobilityStore = defineStore('mobility', {
  state: () => ({
    me: null,
    online: [],
    catalog: emptyCatalog(),
    graph: { nodes: [], edges: [] },
    current: null,
    preview: null,
    individualRoute: null,
    connected: false,
    loading: true,
    busy: false,
    error: '',
    notice: '',
    mapAction: null,
    showNetwork: false,
    localPosition: null,
    provider: 'local',
    staleSeconds: 60,
    panelOpen: true,
  }),
  getters: {
    myself: state => state.online.find(p => p.id === state.me?.id),
    result: state => state.preview || state.current,
  },
  actions: {
    async initialize() {
      try {
        this.me = await api('/me');
        await Promise.all([
          this.loadCatalog(),
          this.loadGraph(),
          this.loadCurrent(),
          api('/health').then(health => {
            this.provider = health.routing_provider;
            this.staleSeconds = health.position_stale_seconds;
          }),
        ]);
        socket = io({ withCredentials: true, autoConnect: false });
        socket.on('connect', async () => {
          this.connected = true;
          this.error = '';
          try {
            await Promise.all([
              this.loadCatalog(),
              this.loadGraph(),
              this.loadCurrent(),
              api('/me').then(me => { this.me = me; }),
            ]);
            this.sendPosition();
          } catch (error) {
            this.error = error.message;
          }
        });
        socket.on('disconnect', () => { this.connected = false; });
        socket.on('connect_error', async error => {
          this.connected = false;
          this.error = `Real-time connection: ${error.message}`;
          if (error.message !== 'Session is missing.') return;

          try {
            this.me = await api('/me');
            socket.connect();
          } catch {
            // Keep the connection error visible if the session cannot be refreshed.
          }
        });
        socket.on('presence:changed', online => {
          this.online = online;
          const own = online.find(p => p.id === this.me?.id);
          if (own && (
            own.nickname !== this.me.nickname ||
            own.mode !== this.me.mode ||
            own.available_at !== this.me.available_at
          )) {
            this.me = {
              ...this.me,
              nickname: own.nickname,
              mode: own.mode,
              available_at: own.available_at,
            };
          }
        });
        socket.on('catalog:changed', () => {
          this.preview = null;
          this.loadCatalog().catch(error => { this.error = error.message; });
        });
        socket.on('graph:changed', graph => {
          this.graph = graph;
          this.preview = null;
          this.individualRoute = null;
          this.loadCatalog().catch(error => { this.error = error.message; });
        });
        socket.on('meeting:changed', meeting => { this.current = meeting; this.preview = null; this.individualRoute = null; });
        socket.on('meeting:tracking', update => {
          if (this.current?.id !== update.meeting_id) return;
          const participant = this.current.participants.find(item => item.user_id === update.user_id);
          if (!participant) return;

          participant.tracking = update;
          if (update.route) participant.route = update.route;
        });
        socket.connect();
        heartbeat = setInterval(() => {
          if (socket?.connected && this.localPosition?.source === 'manual') {
            socket.emit('position:heartbeat', {});
          }
        }, 20000);
      } catch (error) {
        this.error = error.message;
      } finally {
        this.loading = false;
      }
    },
    async loadCatalog() {
      this.catalog = await api('/catalog');
    },

    async loadGraph() {
      this.graph = await api('/graph');
    },

    async loadCurrent() {
      this.current = await api('/meetings/current');
    },

    async updateProfile(data) {
      try {
        this.me = await api('/me', { method: 'PATCH', body: data });
        this.preview = null;
      } catch (error) {
        this.error = error.message;
      }
    },

    setPosition(position) {
      this.localPosition = position;
      this.preview = null;
      this.sendPosition();
    },

    sendPosition() {
      if (!socket?.connected || !this.localPosition) return;
      const position = this.localPosition;
      if (position.source === 'gps' && Date.now() - position.timestamp > this.staleSeconds * 1000) return;
      socket.timeout(10000).emit(
        'position:update',
        { ...position, timestamp: position.timestamp ?? Date.now() },
        (error, result) => {
          if (error) {
            this.error = 'Position was not sent. Check your connection.';
          } else if (!result?.ok) {
            this.error = result?.error || 'Position rejected.';
          }
        },
      );
    },

    async optimize() {
      this.busy = true;
      this.error = '';
      try {
        this.preview = await api('/meetings/optimize', { method: 'POST', body: {} });
        this.individualRoute = null;
      } catch (error) {
        this.error = error.message;
      } finally {
        this.busy = false;
      }
    },

    async createMeeting() {
      this.busy = true;
      try {
        this.current = await api('/meetings', { method: 'POST', body: {} });
        this.preview = null;
        this.notice = 'Meeting shared with all participants.';
      } catch (error) {
        this.error = error.message;
      } finally {
        this.busy = false;
      }
    },

    async finishMeeting() {
      try {
        await api(`/meetings/${this.current.id}`, { method: 'DELETE' });
        this.current = null;
      } catch (error) {
        this.error = error.message;
      }
    },

    progress(state) {
      if (!socket?.connected || !this.current) return;

      socket.timeout(10000).emit(
        'meeting:progress',
        { meeting_id: this.current.id, state },
        (error, reply) => {
          if (error || !reply?.ok) this.error = reply?.error || 'Progress was not sent.';
        },
      );
    },

    async calculateRoute(pointId, buildingId = null, roomId = null) {
      this.busy = true;
      try {
        const destination = buildingId
          ? { building_id: buildingId }
          : roomId
            ? { room_id: roomId }
            : { point_id: pointId };
        this.individualRoute = await api('/routes/calculate', {
          method: 'POST',
          body: destination,
        });
        this.notice = 'Your route is displayed on the map.';
      } catch (error) {
        this.error = error.message;
      } finally {
        this.busy = false;
      }
    },

    dispose() {
      clearInterval(heartbeat);
      socket?.disconnect();
    },
  },
});
