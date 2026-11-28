<script setup>
import { computed, ref, watch } from 'vue';
import { useMobilityStore } from '../stores/mobility.js';
import { api } from '../services/api.js';
import { lineDistance } from '../services/format.js';
import Icon from './Icon.vue';
const props = defineProps({ resource: { type: String, default: 'points' }, draft: Object });
const emit = defineEmits(['close','draw','pick-location']);
const store = useMobilityStore();
const focusedBuilding = computed(() => props.resource === 'buildings' && Boolean(props.draft?.id));
const currentBuilding = computed(() => store.catalog.buildings.find(building => building.id === props.draft?.id) || props.draft);
const buildingContext = computed(() => {
  if (props.resource === 'buildings') return props.draft?.id || null;
  if (props.resource === 'floors') return props.draft?.building_id || null;
  if (props.resource === 'rooms') return store.catalog.floors.find(floor => floor.id === props.draft?.floor_id)?.building_id || null;
  return null;
});
const definitions = {
  points: {
    title: 'Shared places',
    table: 'points_of_interest',
    fields: [
      ['name', 'Name', 'text'],
      ['description', 'Description', 'textarea'],
      ['category', 'Category', 'category'],
      ['is_meeting_place', 'Allow meetings', 'checkbox'],
      ['room_id', 'Linked room', 'rooms'],
      ['lat', 'Latitude', 'number'],
      ['lng', 'Longitude', 'number'],
      ['node_id', 'Node (optional)', 'nodes'],
    ],
  },
  campuses: {
    title: 'Campus',
    table: 'campuses',
    fields: [
      ['name', 'Name', 'text'],
      ['description', 'Description', 'textarea'],
      ['is_demo', 'Demo dataset', 'checkbox'],
      ['boundary', 'GeoJSON boundary (optional)', 'json'],
    ],
  },
  buildings: {
    title: 'Buildings',
    table: 'buildings',
    fields: [
      ['campus_id', 'Campus', 'campuses'],
      ['name', 'Name', 'text'],
      ['description', 'Description', 'textarea'],
      ['lat', 'Latitude', 'number'],
      ['lng', 'Longitude', 'number'],
    ],
  },
  floors: {
    title: 'Floors',
    table: 'floors',
    fields: [
      ['building_id', 'Building', 'buildings'],
      ['level', 'Level', 'number'],
      ['name', 'Name (optional)', 'text'],
    ],
  },
  rooms: {
    title: 'Rooms',
    table: 'rooms',
    fields: [
      ['floor_id', 'Floor', 'floors'],
      ['name', 'Name / number', 'text'],
      ['description', 'Description', 'textarea'],
      ['is_meeting_place', 'Allow meetings', 'checkbox'],
      ['duration_seconds', 'Indoor duration (seconds)', 'number'],
      ['instructions', 'Indoor directions', 'textarea'],
    ],
  },
  nodes: {
    title: 'Network nodes',
    table: 'nodes',
    fields: [
      ['name', 'Name', 'text'],
      ['lat', 'Latitude', 'number'],
      ['lng', 'Longitude', 'number'],
      ['kind', 'Type', 'kind'],
      ['modes', 'Allowed modes', 'modes'],
      ['transition_seconds', 'Parking time (seconds)', 'number'],
    ],
  },
  edges: {
    title: 'Network connections',
    table: 'edges',
    fields: [
      ['source', 'Source node', 'nodes'],
      ['target', 'Destination node', 'nodes'],
      ['directed', 'One-way', 'checkbox'],
      ['geometry', 'GeoJSON path', 'json'],
      ['distance_meters', 'Distance (meters)', 'number'],
      ['costs', 'Durations per mode, in seconds', 'json'],
    ],
  },
};
const selected = ref(props.resource), form = ref({}), editingId = ref(null), saving = ref(false), localError = ref(''), automaticConnection = ref(false);
const routeModes = ref(['walk']);
const definition = computed(() => definitions[selected.value]);
const visibleFields = computed(() => definition.value.fields.filter(([key]) => !automaticConnection.value || !['source','target','geometry','distance_meters','costs'].includes(key)));
const rows = computed(() => {
  const records = ['nodes','edges'].includes(selected.value) ? store.graph[selected.value] : store.catalog[definition.value.table];
  if (!buildingContext.value) return records;
  if (['buildings', 'floors'].includes(selected.value)) return records.filter(row => (selected.value === 'buildings' ? row.id : row.building_id) === buildingContext.value);
  if (selected.value === 'rooms') return records.filter(row => store.catalog.floors.some(floor => floor.id === row.floor_id && floor.building_id === buildingContext.value));
  return records;
});
function choices(type) {
  if (type === 'category') {
    return [
      ['home', 'Home'],
      ['library', 'Library'],
      ['cafe', 'Cafeteria'],
      ['parking', 'Parking'],
      ['room', 'Room'],
      ['meeting', 'Meeting'],
      ['other', 'Other'],
    ].map(([id, name]) => ({ id, name }));
  }
  if (type === 'kind') {
    return [['road', 'Road'], ['path', 'Walking path'], ['parking', 'Parking']]
      .map(([id, name]) => ({ id, name }));
  }

  const items = type === 'nodes' ? store.graph.nodes : store.catalog[type] || [];
  return items
    .filter(row => {
      if (!buildingContext.value || !['buildings', 'floors'].includes(type)) return true;
      return (type === 'buildings' ? row.id : row.building_id) === buildingContext.value;
    })
    .map(row => ({
      id: row.id,
      name: type === 'floors'
        ? `${store.catalog.buildings.find(building => building.id === row.building_id)?.name || ''} · level ${row.level} ${row.name}`
        : type === 'rooms'
          ? `${row.name} · ${store.catalog.floors.find(floor => floor.id === row.floor_id)?.name || ''}`
          : row.name,
    }));
}
function newForm(draft = {}) {
  draft ||= {};
  if (buildingContext.value) {
    if (selected.value === 'floors') draft = { building_id: buildingContext.value, ...draft };
    if (selected.value === 'rooms' && !draft.floor_id) draft = { floor_id: choices('floors')[0]?.id, ...draft };
  }
  automaticConnection.value = selected.value === 'edges' && Boolean(draft.geometry) && !draft.id;
  editingId.value = draft.id || null; localError.value = '';
  const data = {};
  for (const [key,,type] of definition.value.fields) {
    let value = draft[key];
    if (value === undefined) {
      if (type === 'checkbox') value = false;
      else if (type === 'modes') value = ['walk'];
      else if (type === 'number') value = key === 'transition_seconds' ? 120 : key === 'duration_seconds' ? 0 : key === 'level' ? 0 : '';
      else if (key === 'costs') value = { walk: 60 };
      else if (type === 'json') value = null;
      else if (['category','kind','campuses','buildings','floors'].includes(type)) value = choices(type)[0]?.id || '';
      else value = '';
    }
    data[key] = type === 'json' ? value ? JSON.stringify(value,null,2) : '' : value;
  }
  if (selected.value === 'edges' && draft.geometry && !draft.id) {
    const nearest = coordinate => [...store.graph.nodes].sort((a,b)=>Math.hypot(a.lng-coordinate[0],a.lat-coordinate[1])-Math.hypot(b.lng-coordinate[0],b.lat-coordinate[1]))[0]?.id;
    data.source = nearest(draft.geometry.coordinates[0]); data.target = nearest(draft.geometry.coordinates.at(-1));
    const distance = lineDistance(draft.geometry.coordinates); data.distance_meters = distance; data.costs = JSON.stringify({ walk: distance/1.35 },null,2);
  }
  form.value = data;
}
watch(selected, () => newForm());
watch(() => [props.resource,props.draft], () => { selected.value = props.resource; newForm(props.draft); }, { immediate: true });
watch(() => form.value.room_id, room => {
  if (selected.value !== 'points') return;
  if (room) { form.value.lat = ''; form.value.lng = ''; form.value.node_id = ''; }
});
function payload() {
  const data = {};
  for (const [key,,type] of definition.value.fields) {
    const value = form.value[key];
    if (type === 'json') data[key] = value ? JSON.parse(value) : null;
    else if (type === 'number') data[key] = value === '' || value == null ? null : Number(value);
    else if (key.endsWith('_id') && !value) data[key] = null;
    else data[key] = value;
  }
  if (selected.value === 'edges' && automaticConnection.value) {
    if (!routeModes.value.length) throw new Error('Choose a transport mode.');
    data.costs = Object.fromEntries(routeModes.value.map(mode => [mode, data.distance_meters / (mode === 'car' ? 8.33 : 1.35)]));
  }
  return data;
}
async function save() {
  saving.value = true; localError.value = '';
  try {
    const path = automaticConnection.value ? '/graph/connections' : ['nodes','edges'].includes(selected.value) ? `/graph/${selected.value}` : `/${selected.value}`;
    const data = payload(); if (automaticConnection.value) { delete data.source; delete data.target; }
    await api(`${path}${editingId.value ? `/${editingId.value}` : ''}`, { method: editingId.value ? 'PATCH' : 'POST', body: data });
      await Promise.all([store.loadCatalog(),store.loadGraph()]); store.notice = 'Changes saved and shared.';
      if (focusedBuilding.value && selected.value === 'buildings') newForm(currentBuilding.value);
      else newForm();
  } catch (error) { localError.value = error.message; } finally { saving.value = false; }
}
async function remove(row) {
  if (!window.confirm(`Delete “${row.name || row.id}”? Dependent items will also be deleted.`)) return;
  try { const path = ['nodes','edges'].includes(selected.value) ? `/graph/${selected.value}` : `/${selected.value}`; await api(`${path}/${row.id}`, { method: 'DELETE' }); await Promise.all([store.loadCatalog(),store.loadGraph()]); newForm(); } catch (error) { localError.value = error.message; }
}
function draw() { emit('draw', 'edge'); }
function pick() { try { emit('pick-location', { resource: selected.value, draft: { ...payload(), ...(editingId.value ? { id: editingId.value } : {}) } }); } catch (error) { localError.value = error.message; } }
function connectNodes() {
  const a = store.graph.nodes.find(n=>n.id===form.value.source), b = store.graph.nodes.find(n=>n.id===form.value.target);
  if (!a || !b || a.id===b.id) { localError.value = 'Select two different nodes.'; return; }
  const geometry = { type: 'LineString', coordinates: [[a.lng,a.lat],[b.lng,b.lat]] };
  const distance = lineDistance(geometry.coordinates);
  form.value.geometry = JSON.stringify(geometry,null,2); form.value.distance_meters = distance;
  form.value.costs = JSON.stringify(Object.fromEntries(a.modes.filter(m=>b.modes.includes(m)).map(m=>[m,distance/(m==='walk'?1.35:8.33)])),null,2);
}
</script>
<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section
      class="manager"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manager-title"
      @keydown.esc="emit('close')"
    >
      <header class="manager-header">
        <div>
          <h2 id="manager-title">{{ focusedBuilding ? currentBuilding?.name : 'Campus data' }}</h2>
        </div>
        <button class="icon-button" aria-label="Close manager" @click="emit('close')">
          <Icon name="close" />
        </button>
      </header>

      <nav v-if="focusedBuilding" class="manager-tabs" aria-label="Building sections">
        <button
          v-for="key in ['buildings', 'floors', 'rooms']"
          :key="key"
          :class="{ active: selected === key }"
          @click="selected = key"
        >
          {{ definitions[key].title }}
        </button>
      </nav>
      <nav v-else-if="!buildingContext" class="manager-tabs" aria-label="Data types">
        <button
          v-for="(item, key) in definitions"
          :key="key"
          :class="{ active: selected === key }"
          @click="selected = key"
        >
          {{ item.title }}
        </button>
      </nav>

      <div class="manager-content">
        <aside v-if="!focusedBuilding || selected !== 'buildings'" class="record-list">
          <div class="row between">
            <strong>{{ rows?.length || 0 }} {{ selected }}</strong>
            <button class="text-button" @click="newForm()">+ New</button>
          </div>
          <div v-if="!rows?.length" class="muted">No items saved yet.</div>
          <div
            v-for="row in rows"
            :key="row.id"
            class="record"
            :class="{ active: editingId === row.id }"
          >
            <button @click="newForm(row)">
              {{ row.name || row.id }}
              <small>{{ row.description || row.instructions || (row.directed ? 'One-way' : row.id) }}</small>
            </button>
            <button class="delete-button" aria-label="Delete this item" @click="remove(row)">×</button>
          </div>
        </aside>

        <form class="record-form" @submit.prevent="save">
          <div class="row between">
            <h3>{{ editingId ? 'Edit' : 'Add' }} · {{ definition.title }}</h3>
            <button
              v-if="selected === 'edges' && !editingId"
              type="button"
              class="secondary"
              @click="draw"
            >
              <Icon name="edit" />Draw on the map
            </button>
          </div>

          <button
            v-if="['points', 'buildings', 'nodes'].includes(selected)"
            type="button"
            class="secondary"
            @click="pick"
          >
            <Icon name="pin" />Choose location on map
          </button>
          <button
            v-if="selected === 'edges'"
            type="button"
            class="secondary"
            @click="connectNodes"
          >
            Connect nodes
          </button>

          <div v-if="automaticConnection" class="mode-checks">
            <label><input v-model="routeModes" type="checkbox" value="walk">Walking</label>
            <label><input v-model="routeModes" type="checkbox" value="car">Driving</label>
          </div>

          <div class="fields">
            <label
              v-for="[key, label, type] in visibleFields"
              :key="key"
              :class="{ wide: ['textarea', 'json', 'modes'].includes(type), check: type === 'checkbox' }"
            >
              <span>{{ label }}</span>
              <textarea
                v-if="type === 'textarea' || type === 'json'"
                v-model="form[key]"
                :rows="type === 'json' ? 6 : 3"
                :class="{ code: type === 'json' }"
                :aria-label="label"
              />
              <input
                v-else-if="type === 'checkbox'"
                v-model="form[key]"
                type="checkbox"
                :aria-label="label"
              >
              <div v-else-if="type === 'modes'" class="mode-checks">
                <label><input v-model="form[key]" type="checkbox" value="walk">Walking</label>
                <label><input v-model="form[key]" type="checkbox" value="car">Driving</label>
              </div>
              <input
                v-else-if="type === 'number'"
                v-model="form[key]"
                type="number"
                step="any"
                :aria-label="label"
              >
              <input
                v-else-if="type === 'text'"
                v-model="form[key]"
                type="text"
                :maxlength="key === 'name' ? 120 : 10000"
                :aria-label="label"
              >
              <select v-else v-model="form[key]" :aria-label="label">
                <option value="">— Select / none —</option>
                <option v-for="option in choices(type)" :key="option.id" :value="option.id">
                  {{ option.name }}
                </option>
              </select>
            </label>
          </div>

          <p v-if="localError" class="error-inline" role="alert">{{ localError }}</p>
          <div class="form-footer">
            <button type="button" class="secondary" @click="emit('close')">Close</button>
            <button class="primary" :disabled="saving">
              {{ saving ? 'Saving…' : 'Save and share' }}
            </button>
          </div>
        </form>
      </div>
    </section>
  </div>
</template>
