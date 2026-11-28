export function duration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${Math.ceil(seconds)} s`;
  const minutes = Math.ceil(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}
export function time(timestamp) { return timestamp ? new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(timestamp) : '—'; }
export function pointPosition(point, catalog) {
  if (point.room_id) {
    const room = catalog.rooms.find(r => r.id === point.room_id), floor = catalog.floors.find(f => f.id === room?.floor_id);
    const building = catalog.buildings.find(b => b.id === floor?.building_id);
    return building && Number.isFinite(building.lat) && Number.isFinite(building.lng) ? { lat: building.lat, lng: building.lng } : null;
  }
  return point.lat != null && point.lng != null ? point : null;
}
export const statusLabels = { late: 'Late', early: 'Early', 'on-time': 'On time', stale: 'Stale position', offline: 'Offline', unreachable: 'Route unreachable', indoor: 'Inside the building', arrived: 'Arrival confirmed' };
export function participantColor(id, selfId) {
  if (id === selfId) return '#086b64';
  const palette = ['#5360d2','#cc7b17','#ba5383','#2a83a0'];
  const hash = [...(id || '')].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 0);
  return palette[hash % palette.length];
}
export function lineDistance(coordinates) {
  let distance = 0;
  const rad = n => n * Math.PI / 180;
  for (let i = 1; i < coordinates.length; i++) {
    const [lng1, lat1] = coordinates[i-1], [lng2, lat2] = coordinates[i];
    const x = Math.sin(rad(lat2-lat1)/2)**2 + Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(rad(lng2-lng1)/2)**2;
    distance += 6371000*2*Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0,1-x)));
  }
  return distance;
}
