export function haversine(a, b) {
  const rad = n => n * Math.PI / 180;
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
}

export function lineLength(coordinates) {
  return coordinates.slice(1).reduce((sum, b, i) => sum + haversine({ lng: coordinates[i][0], lat: coordinates[i][1] }, { lng: b[0], lat: b[1] }), 0);
}

// Project onto every segment, retaining the position along the complete polyline.
export function projectOnLine(position, coordinates) {
  const scale = Math.cos(position.lat * Math.PI / 180);
  let best = null, along = 0;
  const total = lineLength(coordinates);
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1], b = coordinates[i];
    const dx = (b[0] - a[0]) * scale, dy = b[1] - a[1];
    const length = haversine({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
    const ratio = Math.max(0, Math.min(1, ((position.lng - a[0]) * scale * dx + (position.lat - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const coordinate = [a[0] + ratio * (b[0] - a[0]), a[1] + ratio * (b[1] - a[1])];
    const distance = haversine(position, { lng: coordinate[0], lat: coordinate[1] });
    if (!best || distance < best.distance) best = { coordinate, distance, along: along + ratio * length, total, segment: i - 1 };
    along += length;
  }
  return best;
}

export function sliceLine(coordinates, from, to) {
  if (from.along > to.along) return sliceLine(coordinates, to, from).reverse();
  return [from.coordinate, ...coordinates.slice(from.segment + 1, to.segment + 1), to.coordinate]
    .filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
}

export function containsPosition(geometry, position) {
  const inRing = ring => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > position.lat) !== (b[1] > position.lat) && position.lng < (b[0] - a[0]) * (position.lat - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.some(rings => inRing(rings[0]) && !rings.slice(1).some(inRing));
}
export function decodePolyline(encoded, precision = 6) {
  let index = 0, lat = 0, lng = 0;
  const coordinates = [];
  const read = () => {
    let shift = 0, value = 0, byte;
    do {
      if (index >= encoded.length || shift > 30) throw new Error('Invalid polyline');
      byte = encoded.charCodeAt(index++) - 63; value |= (byte & 31) << shift; shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (index < encoded.length) { lat += read(); lng += read(); coordinates.push([lng / 10 ** precision, lat / 10 ** precision]); }
  return coordinates;
}
