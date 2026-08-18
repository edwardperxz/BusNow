/**
 * Corredor de ruta: el tramo del trazado que el bus está OBLIGADO a recorrer para llegar a la
 * parada de abordaje.
 *
 * El ETA no puede calcularse con un ruteo libre bus→parada: el camino más rápido en coche casi
 * nunca coincide con el recorrido del bus (sentidos únicos, vueltas, desvíos por paradas). Aquí se
 * proyectan bus y parada sobre la polilínea de la ruta, se recorta el tramo entre ambos y se
 * submuestrea a un puñado de waypoints. Ese tramo es lo que se envía al proveedor de ruteo, que así
 * queda forzado a seguir el recorrido real.
 *
 * La geometría replica la del cliente (`src/utils/geo.ts`) para que ambos lados razonen igual sobre
 * `alongMeters` (distancia acumulada a lo largo del trazado).
 */

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface PolylineProjection {
  latitude: number;
  longitude: number;
  /** Distancia perpendicular del punto al trazado. */
  distanceMeters: number;
  /** Distancia acumulada a lo largo del trazado hasta la proyección. */
  alongMeters: number;
  segmentIndex: number;
}

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDlat = Math.sin(dLat / 2);
  const sinDlon = Math.sin(dLon / 2);
  const aa = sinDlat * sinDlat + Math.cos(lat1) * Math.cos(lat2) * sinDlon * sinDlon;
  return R * 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa));
}

function toLocalMeters(point: LatLngPoint, referenceLatitude: number) {
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLon = 111320 * Math.max(Math.cos((referenceLatitude * Math.PI) / 180), 0.3);
  return {
    x: point.longitude * metersPerDegreeLon,
    y: point.latitude * metersPerDegreeLat,
  };
}

function fromLocalMeters(point: { x: number; y: number }, referenceLatitude: number): LatLngPoint {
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

  const t = Math.max(
    0,
    Math.min(1, ((point.x - segmentStart.x) * dx + (point.y - segmentStart.y) * dy) / lengthSquared)
  );

  return { x: segmentStart.x + t * dx, y: segmentStart.y + t * dy };
}

/**
 * Proyecta un punto sobre la polilínea y devuelve la posición a lo largo del trazado.
 * `alongMeters` es lo que permite saber quién va delante: un bus con `alongMeters` menor que el de
 * la parada aún no la ha alcanzado.
 */
export function projectOntoPolyline(
  point: LatLngPoint,
  polyline: LatLngPoint[]
): PolylineProjection | null {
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

  let best: PolylineProjection = {
    latitude: polyline[0].latitude,
    longitude: polyline[0].longitude,
    distanceMeters: Number.POSITIVE_INFINITY,
    alongMeters: 0,
    segmentIndex: 0,
  };

  let cumulativeMeters = 0;

  for (let index = 0; index < polyline.length - 1; index += 1) {
    const start = toLocalMeters(polyline[index], referenceLatitude);
    const end = toLocalMeters(polyline[index + 1], referenceLatitude);
    const projected = projectPointToSegment(localPoint, start, end);
    const projectedLatLng = fromLocalMeters(projected, referenceLatitude);
    const distance = haversineDistanceMeters(point, projectedLatLng);

    if (distance < best.distanceMeters) {
      best = {
        latitude: projectedLatLng.latitude,
        longitude: projectedLatLng.longitude,
        distanceMeters: distance,
        alongMeters: cumulativeMeters + haversineDistanceMeters(polyline[index], projectedLatLng),
        segmentIndex: index,
      };
    }

    cumulativeMeters += haversineDistanceMeters(polyline[index], polyline[index + 1]);
  }

  return best;
}

/**
 * Recorta el tramo de la polilínea comprendido entre dos distancias acumuladas, insertando los
 * puntos exactos de corte en los extremos. El resultado empieza exactamente en `fromAlong` y
 * termina exactamente en `toAlong`, para que el corredor no se pase de largo ni se quede corto.
 */
export function sliceBetween(
  polyline: LatLngPoint[],
  fromAlong: number,
  toAlong: number
): LatLngPoint[] {
  if (polyline.length < 2 || toAlong <= fromAlong) {
    return [];
  }

  const interpolate = (start: LatLngPoint, end: LatLngPoint, ratio: number): LatLngPoint => ({
    latitude: start.latitude + (end.latitude - start.latitude) * ratio,
    longitude: start.longitude + (end.longitude - start.longitude) * ratio,
  });

  const result: LatLngPoint[] = [];
  let cumulative = 0;

  for (let index = 0; index < polyline.length - 1; index += 1) {
    const start = polyline[index];
    const end = polyline[index + 1];
    const segmentLength = haversineDistanceMeters(start, end);
    const segmentStart = cumulative;
    const segmentEnd = cumulative + segmentLength;

    if (segmentEnd >= fromAlong && segmentStart <= toAlong && segmentLength > 0) {
      // Punto de entrada al tramo recortado.
      if (result.length === 0) {
        const ratio = Math.max(0, Math.min(1, (fromAlong - segmentStart) / segmentLength));
        result.push(interpolate(start, end, ratio));
      }

      if (segmentEnd <= toAlong) {
        result.push(end);
      } else {
        // Punto de salida: el corte cae dentro de este segmento.
        const ratio = Math.max(0, Math.min(1, (toAlong - segmentStart) / segmentLength));
        result.push(interpolate(start, end, ratio));
        break;
      }
    }

    cumulative = segmentEnd;
  }

  return result.length >= 2 ? result : [];
}

/**
 * Reduce una lista de puntos a como máximo `maxPoints`, repartidos por DISTANCIA (no por índice).
 * Repartir por índice concentraría los waypoints donde el trazado tiene más vértices (curvas) y
 * dejaría las rectas largas sin anclaje, que es justo donde el proveedor se desviaría de la ruta.
 * Siempre se preservan el primer y el último punto.
 */
export function downsample(points: LatLngPoint[], maxPoints: number): LatLngPoint[] {
  if (maxPoints < 2) {
    throw new Error("downsample requiere maxPoints >= 2");
  }

  if (points.length <= maxPoints) {
    return [...points];
  }

  const cumulative: number[] = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulative.push(cumulative[index - 1] + haversineDistanceMeters(points[index - 1], points[index]));
  }

  const totalLength = cumulative[cumulative.length - 1];
  if (totalLength === 0) {
    return [points[0], points[points.length - 1]];
  }

  const result: LatLngPoint[] = [points[0]];
  let cursor = 1;

  // Puntos interiores equiespaciados por distancia; los extremos se añaden aparte.
  for (let step = 1; step < maxPoints - 1; step += 1) {
    const targetDistance = (totalLength * step) / (maxPoints - 1);
    while (cursor < points.length - 1 && cumulative[cursor] < targetDistance) {
      cursor += 1;
    }
    const candidate = points[cursor];
    if (candidate !== result[result.length - 1]) {
      result.push(candidate);
    }
  }

  result.push(points[points.length - 1]);
  return result;
}

/** Longitud total de una polilínea en metros. */
export function polylineLengthMeters(points: LatLngPoint[]): number {
  let total = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    total += haversineDistanceMeters(points[index], points[index + 1]);
  }
  return total;
}
