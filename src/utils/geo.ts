// Utilidades geográficas y formateo sencillo

export function haversineDistanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000; // metros
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDlat = Math.sin(dLat / 2);
  const sinDlon = Math.sin(dLon / 2);
  const aa = sinDlat * sinDlat + Math.cos(lat1) * Math.cos(lat2) * sinDlon * sinDlon;
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa));
  return R * c;
}

function toLocalMeters(point: { latitude: number; longitude: number }, referenceLatitude: number) {
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLon = 111320 * Math.max(Math.cos((referenceLatitude * Math.PI) / 180), 0.3);

  return {
    x: point.longitude * metersPerDegreeLon,
    y: point.latitude * metersPerDegreeLat,
  };
}

function fromLocalMeters(point: { x: number; y: number }, referenceLatitude: number) {
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLon = 111320 * Math.max(Math.cos((referenceLatitude * Math.PI) / 180), 0.3);

  return {
    latitude: point.y / metersPerDegreeLat,
    longitude: point.x / metersPerDegreeLon,
  };
}

function projectPointToSegment(
  point: { x: number; y: number },
  segmentStart: { x: number; y: number },
  segmentEnd: { x: number; y: number }
) {
  const dx = segmentEnd.x - segmentStart.x;
  const dy = segmentEnd.y - segmentStart.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    return segmentStart;
  }

  const t = Math.max(0, Math.min(1, ((point.x - segmentStart.x) * dx + (point.y - segmentStart.y) * dy) / lengthSquared));

  return {
    x: segmentStart.x + t * dx,
    y: segmentStart.y + t * dy,
  };
}

export function nearestPointOnPolyline(
  point: { latitude: number; longitude: number },
  polyline: { latitude: number; longitude: number }[]
) {
  if (polyline.length === 0) {
    return null;
  }

  if (polyline.length === 1) {
    return { ...polyline[0], distanceMeters: haversineDistanceMeters(point, polyline[0]) };
  }

  const referenceLatitude = point.latitude;
  const localPoint = toLocalMeters(point, referenceLatitude);

  let bestPoint = polyline[0];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let index = 0; index < polyline.length - 1; index += 1) {
    const start = toLocalMeters(polyline[index], referenceLatitude);
    const end = toLocalMeters(polyline[index + 1], referenceLatitude);
    const projected = projectPointToSegment(localPoint, start, end);
    const projectedLatLng = fromLocalMeters(projected, referenceLatitude);
    const distance = haversineDistanceMeters(point, projectedLatLng);

    if (distance < bestDistance) {
      bestDistance = distance;
      bestPoint = projectedLatLng;
    }
  }

  return {
    latitude: bestPoint.latitude,
    longitude: bestPoint.longitude,
    distanceMeters: bestDistance,
  };
}

export function distanceToPolylineMeters(
  point: { latitude: number; longitude: number },
  polyline: { latitude: number; longitude: number }[]
) {
  const nearestPoint = nearestPointOnPolyline(point, polyline);
  return nearestPoint?.distanceMeters ?? Number.POSITIVE_INFINITY;
}

export function formatDistance(meters: number) {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatDuration(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hours} h ${rem} min`;
}
