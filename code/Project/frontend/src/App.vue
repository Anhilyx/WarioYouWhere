<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { useMobilityStore } from './stores/mobility.js';
import { useGeolocation } from './composables/useGeolocation.js';
import { time } from './services/format.js';
import MobilityMap from './components/MobilityMap.vue';
import CatalogManager from './components/CatalogManager.vue';
import MeetingResult from './components/MeetingResult.vue';
import Icon from './components/Icon.vue';
import logoUrl from './assets/wario-you-where-logo.png';
const store = useMobilityStore();
const geo = useGeolocation(store);
const map = ref();
const admin = window.location.pathname.replace(/\/$/, '') === '/admin';
const manager = ref(null);
const draft = ref(null);
const nickname = ref('');
const availability = ref('now');
const availableDate = ref('');
let noticeTimer;

function openManager(data) {
  if (!admin) return;
  manager.value = data.resource;
  draft.value = data.draft || null;
}

function manual() {
  geo.stop();
  store.mapAction = 'position';
}

function picked(position) {
  const { lat, lng, action } = position;

  if (action === 'position') {
    if (!admin) {
      store.setPosition({ lat, lng, accuracy: 0, source: 'manual', timestamp: Date.now() });
    }
  } else if (action === 'building') {
    openManager({
      resource: 'buildings',
      draft: {
        ...(draft.value || {}),
        campus_id: store.catalog.campuses[0]?.id,
        name: draft.value?.name || 'New building',
        lat,
        lng,
      },
    });
  } else {
    const resource = action === 'point' ? 'points' : 'nodes';
    openManager({
      resource,
      draft: { ...(draft.value || {}), lat, lng, room_id: null, node_id: null },
    });
  }

  store.mapAction = null;
}

function draw(action) {
  manager.value = null;
  draft.value = null;
  store.mapAction = store.mapAction === action ? null : action;
}

function pickLocation(data) {
  draft.value = data.draft;
  manager.value = null;
  store.mapAction = { points: 'point', buildings: 'building', nodes: 'node' }[data.resource];
}

function updateAvailability() {
  if (availability.value === 'now') {
    store.updateProfile({ available_at: null });
    return;
  }

  if (!availableDate.value) return;
  const timestamp = new Date(availableDate.value).getTime();
  if (Number.isFinite(timestamp)) store.updateProfile({ available_at: timestamp });
}

watch(() => store.me, me => {
  if (!me) return;

  nickname.value = me.nickname;
  availability.value = me.available_at && me.available_at > Date.now() ? 'later' : 'now';
  if (me.available_at) {
    const date = new Date(me.available_at);
    availableDate.value = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  }
}, { deep: true });

watch(() => store.notice, () => {
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    store.notice = '';
  }, 7000);
});

onMounted(() => {
  if (admin) store.showNetwork = true;
  store.initialize();
});

onUnmounted(() => {
  store.dispose();
  clearTimeout(noticeTimer);
});
</script>
<template>
  <div class="application" :class="{admin}">
    <header class="topbar">
      <a class="brand" href="/" aria-label="WarioYouWhere">
        <img class="brand-logo" :src="logoUrl" alt="WarioYouWhere" />
        <span>WarioYouWhere</span>
      </a>
    </header>

    <main class="workspace">
      <aside v-if="!admin" class="sidebar" :class="{ collapsed: !store.panelOpen }">
        <button class="mobile-panel-handle" @click="store.panelOpen = !store.panelOpen" :aria-expanded="store.panelOpen">
          {{ store.panelOpen ? 'Collapse panel' : 'Participants and meetings' }}
          <Icon name="chevron" />
        </button>
        <div class="sidebar-content">
        <section class="profile-card">
          <div class="row">
            <div class="avatar">{{ (store.me?.nickname || '?').slice(0, 1).toUpperCase() }}</div>
            <form class="nickname-form" @submit.prevent="store.updateProfile({ nickname })">
              <label for="nickname">Your nickname</label>
              <div class="row">
                <input id="nickname" v-model="nickname" maxlength="60" aria-label="Your nickname" :disabled="!store.me">
                <button type="submit" class="icon-button" aria-label="Save nickname"><Icon name="check" /></button>
              </div>
            </form>
          </div>
        </section>

        <section class="preferences">
          <label class="field-label" for="availability">Departure</label>
          <select id="availability" v-model="availability" @change="updateAvailability">
            <option value="now">I am available now</option>
            <option value="later">From a specific time</option>
          </select>
          <input v-if="availability === 'later'" v-model="availableDate" type="datetime-local" aria-label="Available from" @change="updateAvailability">
          <span class="field-label transport-label">Transport</span>
          <div class="transport-switch">
            <button :class="{ active: store.me?.mode === 'walk' }" @click="store.updateProfile({ mode: 'walk' })">
              <Icon name="walk" />Walking
            </button>
            <button :class="{ active: store.me?.mode === 'car' }" @click="store.updateProfile({ mode: 'car' })">
              <Icon name="car" />Driving + walking
            </button>
          </div>
        </section>

        <section class="position-section">
          <div class="row between">
            <span class="field-label">Your position</span>
            <span class="tiny-tag" :class="{ ready: store.myself?.position }">
              {{ store.myself?.position ? (store.myself.position.source === 'manual' ? 'Manual' : 'GPS') : 'Not set' }}
            </span>
          </div>
          <div class="row">
            <button class="secondary grow" @click="geo.active.value ? geo.stop() : geo.start()">
              <Icon name="locate" />{{ geo.active.value ? 'Stop GPS' : 'Enable GPS' }}
            </button>
            <button class="secondary grow" @click="manual"><Icon name="pin" />On the map</button>
          </div>
        </section>

        <section class="participants-section">
          <div class="row between">
            <h2><Icon name="users" />Participants</h2>
            <span class="count">{{ store.online.length }}</span>
          </div>
          <p v-if="!store.online.length" class="muted">Connecting to the group…</p>
          <div v-for="(person, index) in store.online" :key="person.id" class="participant">
            <span class="participant-number" :class="{ self: person.id === store.me?.id }">{{ index + 1 }}</span>
            <div>
              <strong>{{ person.nickname }}<span v-if="person.id === store.me?.id" class="you">you</span></strong>
              <small>{{ person.position ? 'Position shared' : 'Position not set' }} · {{ person.mode === 'car' ? 'driving' : 'walking' }}</small>
            </div>
            <span class="availability-time">{{ person.available_at && person.available_at > Date.now() ? time(person.available_at) : 'Ready' }}</span>
          </div>
        </section>

        <div class="optimization">
          <button class="primary full optimize-button" @click="store.optimize" :disabled="store.busy || !store.connected">
            <Icon name="arrow" />{{ store.busy ? 'Calculating…' : 'Find the best meeting place' }}
          </button>
        </div>
        </div>
      </aside>

      <section class="map-workspace">
        <MobilityMap ref="map" :admin="admin" @edit="openManager" @map-picked="picked" />
        <div v-if="!admin && geo.searching.value" class="gps-map-overlay" role="status" aria-live="polite">
          <div class="gps-search">
            <svg class="gps-mascot" viewBox="0 0 100 100" aria-hidden="true">
              <ellipse class="gps-shadow" cx="50" cy="83" rx="19" ry="5" />
              <path class="gps-pin" d="M50 76S24 52 24 34a26 26 0 1 1 52 0C76 52 50 76 50 76Z" />
              <circle cx="50" cy="34" r="16" fill="#fff" />
              <ellipse class="gps-eye" cx="44" cy="32" rx="2.5" ry="4" />
              <ellipse class="gps-eye" cx="56" cy="32" rx="2.5" ry="4" />
              <path class="gps-smile" d="M44 40q6 6 12 0" />
              <path class="gps-orbit" d="M15 28q35-25 70 0" />
              <circle class="gps-satellite" cx="15" cy="28" r="4" />
            </svg>
            <span>GPS scout is asking the satellites…</span>
            <i aria-hidden="true"><b></b><b></b><b></b></i>
          </div>
        </div>

        <div class="map-toolbar">
          <button v-if="admin" class="map-tool" :aria-pressed="store.mapAction === 'point'" @click="store.mapAction = store.mapAction === 'point' ? null : 'point'; draft = null">
            <Icon name="plus" />Add a place
          </button>
          <button v-if="!admin" class="map-tool icon-only" aria-label="Center on my position" @click="map.center()"><Icon name="locate" /></button>
          <button v-if="!admin" class="map-tool icon-only" aria-label="Show everyone" @click="map.fitParticipants()"><Icon name="users" /></button>
          <button v-if="admin" class="map-tool icon-only" aria-label="Fit the network" @click="map.fitNetwork()"><Icon name="map" /></button>
          <button v-if="admin" class="map-tool icon-only" aria-label="Show or hide the graph" :aria-pressed="store.showNetwork" @click="store.showNetwork = !store.showNetwork">
            <Icon name="layers" />
          </button>
          <button v-if="admin" class="map-tool" :aria-pressed="store.mapAction === 'building'" title="Place a building marker" @click="store.mapAction = store.mapAction === 'building' ? null : 'building'; draft = null">
            <Icon name="building" />Add building
          </button>
          <button v-if="admin" class="map-tool" :aria-pressed="store.mapAction === 'edge'" title="Draw a route between roads or buildings" @click="draw('edge')">
            <Icon name="plus" />Add route
          </button>
          <button v-if="admin" class="map-tool icon-only" aria-label="Edit paths" @click="map.editPaths()"><Icon name="walk" /></button>
        </div>

        <div v-if="store.mapAction" class="map-instruction">
          <Icon name="pin" />
          <span>{{ store.mapAction === 'position' ? 'Choose your position on the map' : store.mapAction === 'building' ? 'Choose the building marker location' : store.mapAction === 'edge' ? 'Draw a route between roads or buildings' : 'Choose the location on the map' }}</span>
          <button class="icon-button" aria-label="Cancel selection" @click="store.mapAction = null"><Icon name="close" /></button>
        </div>
        <MeetingResult v-if="!admin && !store.mapAction" />
      </section>
    </main>

    <div v-if="store.error" class="toast error-toast" role="alert">
      <span>{{ store.error }}</span>
      <button class="icon-button" aria-label="Dismiss error" @click="store.error = ''"><Icon name="close" /></button>
    </div>
    <div v-else-if="store.notice" class="toast" role="status">
      <span>{{ store.notice }}</span>
      <button class="icon-button" aria-label="Dismiss message" @click="store.notice = ''"><Icon name="close" /></button>
    </div>
    <div v-if="store.loading" class="loading-overlay">Initializing campus…</div>
    <CatalogManager v-if="manager" :resource="manager" :draft="draft" @close="manager = null" @draw="draw" @pick-location="pickLocation" />
  </div>
</template>
