// Utilidades geográficas y formateo sencillo

/**
 * ¿Es una coordenada que se puede pintar en un mapa?
 *
 * Comprobar solo `Number.isFinite` NO basta, y esa fue la causa de que la app se cerrase al poner
 * un destino: en la BD hay paradas con la longitud sin punto decimal (`-8242429299521820` en vez de
 * `-82.42429299521820`). Es un número perfectamente finito, así que pasaba todos los filtros y
 * llegaba tal cual a `react-native-maps`; en iOS eso no da un error de JavaScript, revienta el
 * mapa nativo y el proceso se cae sin dejar rastro en el log de JS.
 */
export function isRenderableCoordinate(point: {
  latitude: number;
  longitude: number;
} | null | undefined): boolean {
  if (!point) {
    return false;
  }
  const { latitude, longitude } = point;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

/** Descarta del array las coordenadas que no se pueden pintar (ver `isRenderableCoordinate`). */
export function sanitizeCoordinates<T extends { latitude: number; longitude: number }>(
  points: readonly T[] | null | undefined
): T[] {
  if (!points || points.length === 0) {
    return [];
  }
  const clean = points.filter(isRenderableCoordinate);
  // Se devuelve el mismo array cuando no hay nada que quitar: el mapa compara props por identidad y
  // una copia nueva en cada render le haría reprocesar el trazado entero.
  return clean.length === points.length ? (points as T[]) : clean;
}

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

/**
 * Proyecta un punto sobre una polyline y devuelve, además del punto más cercano y su distancia,
 * la distancia acumulada a lo largo del trazado (`alongMeters`) hasta esa proyección.
 *
 * `alongMeters` es la clave para razonar sobre "quién va delante/detrás" en una ruta ordenada
 * origen→destino: un bus con menor `alongMeters` que una parada aún no la ha alcanzado.
 */
export function projectOntoPolyline(
  point: { latitude: number; longitude: number },
  polyline: { latitude: number; longitude: number }[]
): { latitude: number; longitude: number; distanceMeters: number; alongMeters: number; segmentIndex: number } | null {
  if (polyline.length === 0) {
    return null;
  }

  if (polyline.length === 1) {
    return {
      latitude: polyline[0].latitude,
      longitude: polyline[0].longitude,
      distanceMeters: haversineDistanceMeters(point, polyline[0]),
      alongMeters: 0,
      segmentIndex: 0,
    };
  }

  const referenceLatitude = point.latitude;
  const localPoint = toLocalMeters(point, referenceLatitude);

  let best = {
    latitude: polyline[0].latitude,
    longitude: polyline[0].longitude,
    distanceMeters: Number.POSITIVE_INFINITY,
    alongMeters: 0,
    segmentIndex: 0,
  };

  // Longitud acumulada desde el inicio de la polyline hasta el comienzo del segmento actual.
  let cumulativeMeters = 0;

  for (let index = 0; index < polyline.length - 1; index += 1) {
    const start = toLocalMeters(polyline[index], referenceLatitude);
    const end = toLocalMeters(polyline[index + 1], referenceLatitude);
    const projected = projectPointToSegment(localPoint, start, end);
    const projectedLatLng = fromLocalMeters(projected, referenceLatitude);
    const distance = haversineDistanceMeters(point, projectedLatLng);

    if (distance < best.distanceMeters) {
      // Distancia dentro del segmento desde su inicio hasta el punto proyectado.
      const alongSegment = haversineDistanceMeters(polyline[index], projectedLatLng);
      best = {
        latitude: projectedLatLng.latitude,
        longitude: projectedLatLng.longitude,
        distanceMeters: distance,
        alongMeters: cumulativeMeters + alongSegment,
        segmentIndex: index,
      };
    }

    cumulativeMeters += haversineDistanceMeters(polyline[index], polyline[index + 1]);
  }

  return best;
}

export function distanceToPolylineMeters(
  point: { latitude: number; longitude: number },
  polyline: { latitude: number; longitude: number }[]
) {
  const nearestPoint = nearestPointOnPolyline(point, polyline);
  return nearestPoint?.distanceMeters ?? Number.POSITIVE_INFINITY;
}

/**
 * Punto medio de una polyline medido por longitud acumulada (no por índice), para colocar
 * una etiqueta "en el centro" del trazado recorrido. Devuelve null si no hay puntos.
 */
export function polylineMidpoint(
  polyline: { latitude: number; longitude: number }[]
): { latitude: number; longitude: number } | null {
  if (polyline.length === 0) {
    return null;
  }
  if (polyline.length === 1) {
    return { latitude: polyline[0].latitude, longitude: polyline[0].longitude };
  }

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let index = 0; index < polyline.length - 1; index += 1) {
    const length = haversineDistanceMeters(polyline[index], polyline[index + 1]);
    segmentLengths.push(length);
    totalLength += length;
  }

  if (totalLength === 0) {
    return { latitude: polyline[0].latitude, longitude: polyline[0].longitude };
  }

  let remaining = totalLength / 2;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index];
    if (remaining <= length) {
      const ratio = length === 0 ? 0 : remaining / length;
      const start = polyline[index];
      const end = polyline[index + 1];
      return {
        latitude: start.latitude + (end.latitude - start.latitude) * ratio,
        longitude: start.longitude + (end.longitude - start.longitude) * ratio,
      };
    }
    remaining -= length;
  }

  const last = polyline[polyline.length - 1];
  return { latitude: last.latitude, longitude: last.longitude };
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
