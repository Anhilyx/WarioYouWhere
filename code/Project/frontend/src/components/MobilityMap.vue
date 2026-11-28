<script setup>
import { onMounted, onUnmounted, watch, ref } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import '../building-map.css';
import { useMobilityStore } from '../stores/mobility.js';
import { pointPosition, participantColor, lineDistance } from '../services/format.js';
import { api } from '../services/api.js';
const props = defineProps({ admin: Boolean });
const emit = defineEmits(['edit', 'map-picked']);
const store = useMobilityStore(), container = ref();
let map, participants, points, buildings, network, routes, drawn, pathsEditing = false, campusFocused = false, renderedNetworkVersion, renderedVisibility, editedPath = null;
const text = value => { const span = document.createElement('span'); span.textContent = value; return span; };
const safeText = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
function addMapMarkers(items) {
  const projected = items.map(item => ({ item, point: map.latLngToContainerPoint(item.position) }));
  const groups = [];
  for (const entry of projected) {
    const group = groups.find(candidate => candidate.some(other => entry.point.distanceTo(other.point) < 46));
    if (group) group.push(entry); else groups.push([entry]);
  }
  for (const group of groups) {
    if (group.length === 1) { group[0].item.add(); continue; }
    const center = L.latLng(group.reduce((sum, entry) => sum + entry.item.position.lat, 0) / group.length, group.reduce((sum, entry) => sum + entry.item.position.lng, 0) / group.length);
    const byType = new Map();
    group.forEach(({ item }, index) => {
      const type = item.type || 'place';
      if (!byType.has(type)) byType.set(type, []);
      byType.get(type).push({ item, index });
    });
    const reserveTop = [...byType.values()].some(members => members.length === 1) ? 30 : 0;
    const size = map.getSize(), anchor = map.latLngToContainerPoint(center), estimatedHeight = Math.min(320, 8 + reserveTop + Math.ceil(byType.size / 5) * 38);
    const panelColumns = Math.min(5, byType.size), panelWidth = panelColumns * 32 + Math.max(0, panelColumns - 1) * 6 + 12;
    const panelHeight = Math.max(60, Math.min(320, size.y - 24));
    const panelLeft = Math.max(12, Math.min(size.x - panelWidth - 12, anchor.x - panelWidth / 2));
    const panelTop = Math.max(12, Math.min(size.y - Math.min(estimatedHeight, panelHeight) - 12, anchor.y - Math.min(estimatedHeight, panelHeight) - 19));
    const styles = `--cluster-left:${panelLeft - (anchor.x - 19)}px;--cluster-top:${panelTop - (anchor.y - 19)}px;--cluster-width:${panelWidth}px;--cluster-height:${panelHeight}px;--cluster-reserve-top:${reserveTop}px`;
    const detailsWidth = Math.min(360, size.x - 24);
    const detailsHeight = Math.min(182, size.y - 24);
    const kinds = { parking: 'P', participant: 'U', building: '▦', home: 'H', cafe: 'C', library: 'L', room: 'R', meeting: 'M', other: '•', place: '•' };
    const rows = [...byType].map(([type, members], typeIndex) => {
      const glyph = type === 'participant' ? kinds[type] : members[0].item.glyph || kinds[type] || '•';
      const count = members.length > 1 ? `<b class="map-cluster-badge">${members.length}</b>` : '';
      const names = members.length === 1
        ? `<span class="map-cluster-name-tip">${safeText(members[0].item.name)}</span>`
        : `<div class="map-cluster-members" style="--details-max-width:${detailsWidth}px;--details-height:${detailsHeight}px">${members.map(({ item, index }) => `<button type="button" class="map-cluster-member" data-index="${index}">${safeText(item.name)}</button>`).join('')}</div>`;
      return `<div class="map-cluster-type" style="--type-col:${typeIndex % 5};--type-row:${Math.floor(typeIndex / 5)}"><span class="map-cluster-type-icon" aria-label="${safeText(type)}, ${members.length}"><span class="map-cluster-glyph" style="--marker-color:${safeText(members[0].item.color || '#648579')}">${glyph}</span>${count}</span>${names}</div>`;
    }).join('');
    const icon = L.divIcon({ className: 'map-cluster-icon', html: `<div class="map-cluster"><span class="map-cluster-symbol" aria-hidden="true"><i></i><i></i><i></i></span><div class="map-cluster-tooltip" style="${styles}"><div class="map-cluster-items">${rows}</div></div></div>`, iconSize: [38,38], iconAnchor: [19,19] });
    const marker = L.marker(center, { icon, zIndexOffset: 1200, pmIgnore: true }).addTo(participants);
    marker.on('add', () => {
      const root = marker.getElement();
      const lists = root?.querySelectorAll('.map-cluster-members');
      lists?.forEach(list => {
        L.DomEvent.disableScrollPropagation(list);
        L.DomEvent.disableClickPropagation(list);
        list.addEventListener('wheel', event => event.stopPropagation(), { passive: true });
      });
    });
    marker.on('click', event => {
      const button = event.originalEvent.target.closest('.map-cluster-member');
      if (button) {
        L.DomEvent.stop(event.originalEvent);
        const item = group[Number(button.dataset.index)]?.item;
        if (item) map.flyTo(item.position, Math.min(map.getZoom() + 2, 19), { duration: .7 });
      } else map.flyTo(center, Math.min(map.getZoom() + 1, 19), { duration: .7 });
    });
  }
}
function render() {
  if (!map) return;
  const redrawNetwork = !pathsEditing || renderedNetworkVersion !== store.graph.version || renderedVisibility !== store.showNetwork;
  for (const group of [participants, points, routes, buildings]) group.clearLayers();
  if (redrawNetwork) network.clearLayers();
  const catalog = store.catalog;
  const iconItems = [];
  for (const building of catalog.buildings) {
    const position = L.latLng(building.lat, building.lng);
    const marker = L.marker(position, { icon: L.divIcon({ className: 'building-center-icon', html: '<span>▦</span>', iconSize: [34,34], iconAnchor: [17,17] }), pmIgnore: true, zIndexOffset: 240 });
    const showBuildingMenu = () => {
      if (store.mapAction || pathsEditing) return;
      const menu = document.createElement('div'); menu.className = 'map-popup';
      const heading = document.createElement('strong'); heading.textContent = building.name; menu.append(heading);
      const action = (label, callback, icon = null) => {
        const button = document.createElement('button'); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); button.onclick = callback;
        if (icon) {
          button.className = `map-popup-icon-action map-popup-${icon}`;
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', icon === 'edit' ? 'M16 3l5 5L9 20l-6 1 1-6L16 3z' : 'M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m4 4v7m6-7v7');
          svg.append(path); button.append(svg);
        } else button.textContent = label;
        menu.append(button);
      };
      if (props.admin) {
        action('Edit building', () => { map.closePopup(); emit('edit', { resource: 'buildings', draft: building }); }, 'edit');
        action('Delete building', async () => {
          if (!window.confirm(`Delete ${building.name}?`)) return;
          try { await api(`/buildings/${building.id}`, { method: 'DELETE' }); map.closePopup(); await store.loadCatalog(); }
          catch (error) { store.error = error.message; }
        }, 'delete');
      }
      L.popup({ maxWidth: 260 }).setLatLng(position).setContent(menu).openOn(map);
    };
    marker.on('click', event => { L.DomEvent.stopPropagation(event); showBuildingMenu(); });
    iconItems.push({ name: building.name, type: 'building', glyph: '▦', position, color: '#156f66', add: () => marker.bindTooltip(text(building.name), { direction: 'auto' }).addTo(buildings) });
  }
  if (redrawNetwork) for (const edge of store.graph.edges) {
    if (!store.showNetwork && store.mapAction !== 'edge' && edge.id.startsWith('osm-')) continue;
    const layer = L.geoJSON(edge.geometry, { style: { color: edge.costs.car ? '#8c99a9' : '#7aaa98', weight: 3, opacity: .65, dashArray: edge.costs.car ? null : '3 5', className: 'network-edge' }, pmIgnore: !pathsEditing && store.mapAction !== 'edge' }).addTo(network);
    layer.eachLayer(path => {
      path.on('pm:update', () => {
        const geometry = path.toGeoJSON().geometry, distance_meters = lineDistance(geometry.coordinates);
        emit('edit', { resource: 'edges', draft: { ...edge, geometry, distance_meters, costs: Object.fromEntries(Object.entries(edge.costs).map(([mode, time]) => [mode, time * distance_meters / edge.distance_meters])) } });
      });
      if (path.getElement()) path.getElement().dataset.edgeId = edge.id;
      path.on('click', event => {
        if (store.mapAction) return;
        L.DomEvent.stopPropagation(event);
        if (!pathsEditing) {
          if (!props.admin) return;
          const menu = document.createElement('div'); menu.className = 'map-popup';
          const title = document.createElement('strong'); title.textContent = edge.costs.car && edge.costs.walk ? 'Driving + walking route' : edge.costs.car ? 'Driving route' : 'Walking route'; menu.append(title);
          const edit = document.createElement('button'); edit.textContent = 'Edit route'; edit.onclick = () => { map.closePopup(); emit('edit', { resource: 'edges', draft: edge }); }; menu.append(edit);
          const remove = document.createElement('button'); remove.textContent = 'Delete route'; remove.onclick = async () => {
            if (!window.confirm('Delete this route?')) return;
            try { await api(`/graph/edges/${edge.id}`, { method: 'DELETE' }); map.closePopup(); await store.loadGraph(); }
            catch (error) { store.error = error.message; }
          }; menu.append(remove);
          L.popup().setLatLng(event.latlng).setContent(menu).openOn(map);
          return;
        }
        editedPath = { layer: path, geometry: path.toGeoJSON().geometry };
        const interiorVertex = ({ marker }) => {
          const vertices = path.getLatLngs(), position = marker.getLatLng();
          return !position.equals(vertices[0]) && !position.equals(vertices.at(-1));
        };
        path.pm?.enable({ allowSelfIntersection: false, moveVertexValidation: interiorVertex, removeVertexValidation: interiorVertex });
      });
      // Geoman marks the edit after drag-end handlers; disable once it has finished.
      path.on('pm:markerdragend pm:vertexremoved', () => queueMicrotask(() => path.pm?.disable()));
    });
  }
  if (redrawNetwork && (pathsEditing || store.mapAction === 'edge')) for (const node of store.graph.nodes) L.circleMarker([node.lat, node.lng], { radius: node.kind === 'parking' ? 6 : 3, color: '#667f80', fillColor: '#fff', fillOpacity: 1, weight: 1, pmIgnore: true } ).on('click', () => picked(node)).addTo(network);
  renderedNetworkVersion = store.graph.version; renderedVisibility = store.showNetwork;
  if (pathsEditing) {
    network.eachLayer(group => group.eachLayer?.(path => path.bringToFront?.()));
    network.eachLayer(group => group.eachLayer?.(path => {
      if (path.getElement?.()?.dataset.edgeId && !path.getElement().dataset.edgeId.startsWith('osm-')) path.bringToFront();
    }));
  }
  for (const point of catalog.points_of_interest) {
    if (point.room_id) continue;
    const position = pointPosition(point, catalog); if (!position) continue;
    const pointGlyph = ({ parking: 'P', library: 'L', cafe: 'C', home: 'H', room: 'R', meeting: 'M' })[point.category] || '•';
    const marker = L.marker([position.lat, position.lng], { icon: L.divIcon({ className: 'poi-icon', html: `<span>${pointGlyph}</span>`, iconSize: [28,28], iconAnchor: [14,14] }), pmIgnore: true });
    const popup = document.createElement('div'); popup.className = 'map-popup';
    const title = document.createElement('strong'); title.textContent = point.name; popup.append(title);
    const description = document.createElement('p'); description.textContent = point.description; popup.append(description);
    if (!props.admin) { const route = document.createElement('button'); route.textContent = 'My route'; route.onclick = () => store.calculateRoute(point.id); popup.append(route); }
    if (props.admin) {
      const edit = document.createElement('button'); edit.textContent = 'Edit'; edit.onclick = () => emit('edit', { resource: 'points', draft: point }); popup.append(edit);
      const remove = document.createElement('button'); remove.textContent = 'Delete'; remove.onclick = async () => {
        if (!window.confirm(`Delete ${point.name}?`)) return;
        try { await api(`/points/${point.id}`, { method: 'DELETE' }); map.closePopup(); await store.loadCatalog(); }
        catch (error) { store.error = error.message; }
      }; popup.append(remove);
    }
    marker.bindPopup(popup).on('click', () => { if (store.mapAction) { map.closePopup(); picked(position); } });
    iconItems.push({ name: point.name, type: point.category || 'place', glyph: pointGlyph, position: L.latLng(position.lat, position.lng), color: point.category === 'parking' ? '#c48b3b' : '#5a7f68', add: () => marker.bindTooltip(text(point.name), { direction: 'auto' }).addTo(points) });
  }
  if (!props.admin) store.online.forEach((p, index) => {
    if (!p.position) return;
    const mine = p.id === store.me?.id, color = participantColor(p.id, store.me?.id);
    const stale = Date.now() - p.position.updated_at > store.staleSeconds * 1000;
    const marker = L.marker([p.position.lat, p.position.lng], { icon: L.divIcon({ className: `person-icon ${mine ? 'mine' : ''} ${stale ? 'stale' : ''}`, html: `<span style="background:${color}">${index+1}</span>`, iconSize: [34,34], iconAnchor: [17,17] }), zIndexOffset: 1000, pmIgnore: true });
    iconItems.push({ name: `${p.nickname}${mine ? ' (you)' : ''}`, type: 'participant', glyph: String(index + 1), position: L.latLng(p.position.lat, p.position.lng), color, add: () => { marker.bindTooltip(text(`${p.nickname}${mine ? ' (you)' : ''}${stale ? ' · stale position' : ''}`), { direction: 'auto', offset: [0,-15] }).addTo(participants); if (mine && p.position.accuracy > 0) L.circle([p.position.lat,p.position.lng], { radius: p.position.accuracy, color, weight: 1, fillOpacity: .05, pmIgnore: true }).addTo(participants); } });
  });
  addMapMarkers(iconItems);
  const result = store.result;
  const individual = store.individualRoute;
  const displayed = props.admin ? [] : individual ? [{ route: individual, user_id: store.me?.id }] : (result?.participants || []);
  displayed.forEach(p => {
    for (const segment of p.route?.segments || []) {
      if (!segment.geometry) continue;
      L.geoJSON(segment.geometry, { style: { color: segment.kind === 'access' ? '#788187' : participantColor(p.user_id, store.me?.id), weight: segment.kind === 'access' ? 3 : segment.mode === 'car' ? 6 : 4, dashArray: segment.kind === 'access' ? '2 7' : segment.mode === 'walk' ? '7 7' : null, opacity: .9, className: segment.kind === 'access' ? 'route-access' : 'route-network' }, pmIgnore: true }).addTo(routes);
    }
  });
  const place = result?.place || catalog.points_of_interest.find(p => p.id === result?.point_id);
  const meetingPosition = place && pointPosition(place, catalog);
  if (meetingPosition && !props.admin) L.marker([meetingPosition.lat, meetingPosition.lng], { icon: L.divIcon({ className: 'meeting-icon', html: '<span>◎</span>', iconSize: [40,40], iconAnchor: [20,20] }), zIndexOffset: 500, pmIgnore: true }).addTo(routes);
}
function picked(position) {
  if (!store.mapAction || store.mapAction === 'edge') return;
  emit('map-picked', { lat: position.lat, lng: position.lng, action: store.mapAction });
}
function center() {
  const position = store.myself?.position || store.localPosition;
  if (position) focusCampusAndPosition(position); else store.error = 'Set your position first.';
}
function visibleAreaPadding() {
  const coveredByMobilePanel = matchMedia('(max-width: 760px)').matches ? Math.round(map.getSize().y * .43) : 0;
  return { paddingTopLeft: [48, 48], paddingBottomRight: [48, coveredByMobilePanel + 48], maxZoom: 17, animate: true, duration: .9 };
}
function focusCampusAndPosition(position) {
  const campus = store.catalog.campuses.find(c => c.id === 'umlp-montbeliard') || store.catalog.campuses[0];
  const bounds = campus?.boundary ? L.geoJSON(campus.boundary).getBounds() : L.latLngBounds([]);
  bounds.extend([position.lat, position.lng]);
  if (bounds.isValid()) map.fitBounds(bounds, { ...visibleAreaPadding(), duration: 1.05 });
}
function fitParticipants() {
  if (props.admin) return;
  const positions = store.online.filter(person => person.position).map(person => [person.position.lat, person.position.lng]);
  if (!positions.length) { store.error = 'No participant positions are available yet.'; return; }
  map.fitBounds(L.latLngBounds(positions), visibleAreaPadding());
}
function cancelMapOperation() {
  if (store.mapAction) {
    if (store.mapAction === 'edge') map.pm.disableDraw('Line');
    if (drawn) { map.removeLayer(drawn); drawn = null; }
    store.mapAction = null;
    return true;
  }
  if (editedPath) {
    editedPath.layer.setLatLngs(L.geoJSON(editedPath.geometry).getLayers()[0].getLatLngs());
    editedPath.layer.pm?.disable();
    editedPath = null;
    return true;
  }
  if (pathsEditing) { editPaths(); return true; }
  return false;
}
function undoMapStep() {
  if (store.mapAction === 'edge') {
    const tool = map.pm.Draw.Line;
    if (tool?._markers?.length > 1 && typeof tool._removeLastVertex === 'function') tool._removeLastVertex();
    else cancelMapOperation();
    return true;
  }
  if (store.mapAction) { cancelMapOperation(); return true; }
  if (editedPath) {
    editedPath.layer.setLatLngs(L.geoJSON(editedPath.geometry).getLayers()[0].getLatLngs());
    editedPath.layer.pm?.disable();
    editedPath = null;
    return true;
  }
  return false;
}
function fitNetwork() { const nodes = store.graph.nodes; if (nodes.length) map.fitBounds(nodes.map(n => [n.lat,n.lng]), { padding: [70,70], maxZoom: 17 }); }
function editPaths() {
  pathsEditing = !pathsEditing;
  if (!pathsEditing) network.eachLayer(group => group.eachLayer?.(path => path.pm?.disable()));
  renderedNetworkVersion = null; store.showNetwork = true; render();
}
function rememberView() { const center = map.getCenter(); Object.assign(container.value.dataset, { centerLat: center.lat, centerLng: center.lng, zoom: map.getZoom() }); }
function keepPositionVisible(position) {
  if (!map || !Number.isFinite(position?.lat) || !Number.isFinite(position?.lng)) return;
  const point = L.latLng(position.lat, position.lng);
  if (!map.getBounds().pad(-.08).contains(point)) focusCampusAndPosition(position);
}
function focusCampus() {
  if (campusFocused || !map) return;
  const campus = store.catalog.campuses.find(c => c.id === 'umlp-montbeliard') || store.catalog.campuses[0];
  if (!campus) return;
  if (campus.boundary) map.setView(L.geoJSON(campus.boundary).getBounds().getCenter(), 17);
  else if (store.graph.nodes.length) fitNetwork();
  campusFocused = true; rememberView();
}
function fitRoute(route) {
  const coordinates = (route?.segments || []).flatMap(s => s.geometry?.coordinates || []);
  if (coordinates.length > 1) map.fitBounds(coordinates.map(([lng,lat]) => [lat,lng]), { padding: [60,60], maxZoom: 18 });
}
defineExpose({ center, fitNetwork, fitParticipants, editPaths });
onMounted(() => {
  map = L.map(container.value, { zoomControl: false, doubleClickZoom: false }).setView([47.4954,6.8033],17);
  map.pm.setLang('en');
  map.pm.setGlobalOptions({ finishOnEnter: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  network = L.layerGroup().addTo(map); buildings = L.layerGroup().addTo(map); points = L.layerGroup().addTo(map); routes = L.layerGroup().addTo(map); participants = L.layerGroup().addTo(map);
  map.on('moveend zoomend', () => { rememberView(); render(); }); map.on('resize', render); rememberView(); focusCampus();
  map.on('click', event => picked(event.latlng));
  map.on('contextmenu', event => {
    if (!props.admin || !cancelMapOperation()) return;
    L.DomEvent.preventDefault(event.originalEvent);
    L.DomEvent.stopPropagation(event.originalEvent);
  });
  map.on('pm:drawstart', () => map.closePopup());
  map.on('pm:create', event => {
    drawn = event.layer; const geometry = drawn.toGeoJSON().geometry;
    emit('edit', { resource: 'edges', draft: { geometry } });
    map.removeLayer(drawn); drawn = null; store.mapAction = null;
  });
  map.on('pm:drawend', () => { if (store.mapAction === 'edge') store.mapAction = null; });
  const onAdminKeydown = event => {
    if (!props.admin) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('.modal-backdrop')) return;
    const editingText = target instanceof HTMLElement && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
    if (event.key === 'Escape' && cancelMapOperation()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !editingText && undoMapStep()) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  window.addEventListener('keydown', onAdminKeydown, true);
  container.value._onAdminKeydown = onAdminKeydown;
  render();
});
watch(() => store.graph.version, () => { editedPath = null; });
watch(() => [store.catalog,store.online,store.graph,store.result,store.individualRoute,store.showNetwork], render, { deep: true });
watch(() => store.catalog.campuses, focusCampus);
watch(() => store.individualRoute, route => { if (route) fitRoute(route); });
watch(() => [store.myself?.position?.lat, store.myself?.position?.lng, store.myself?.position?.updated_at], ([lat, lng]) => {
  if (!props.admin && Number.isFinite(lat) && Number.isFinite(lng)) keepPositionVisible({ lat, lng });
});
watch(() => store.mapAction, action => {
  if (!map) return;
  map.closePopup();
  render();
  map.pm.disableDraw();
  if (action === 'edge') map.pm.enableDraw('Line', { allowSelfIntersection: false, snappable: true });
});
onUnmounted(() => {
  if (container.value?._onAdminKeydown) window.removeEventListener('keydown', container.value._onAdminKeydown, true);
  map?.remove();
});
</script>
<template><div ref="container" class="map-canvas" :class="{drawing:store.mapAction==='edge'}" aria-label="Campus and participant map"></div></template>
