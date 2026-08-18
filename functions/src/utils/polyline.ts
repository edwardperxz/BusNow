/**
 * Decodificador mínimo de Google Encoded Polyline.
 *
 * Compatible con la geometría que devuelve OSRM en `geometries=polyline`, con la que devuelve
 * Google Routes en `routes.polyline.encodedPolyline`, y con `encodePolyline` del cliente
 * (`src/utils/polyline.ts`). Es la única implementación del decodificador en `functions/`.
 */

export interface DecodedPoint {
  latitude: number;
  longitude: number;
}

export function decodePolyline(encoded: string): DecodedPoint[] {
  const points: DecodedPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }

  return points;
}

/** Variante con las claves `{lat, lng}` que usan los bounds de rutas. */
export function decodePolylineLatLng(encoded: string): Array<{ lat: number; lng: number }> {
  return decodePolyline(encoded).map((point) => ({ lat: point.latitude, lng: point.longitude }));
}

export function encodePolyline(points: DecodedPoint[]): string {
  let lastLat = 0;
  let lastLng = 0;
  let result = "";

  const encodeValue = (value: number): string => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let chunk = "";
    while (v >= 0x20) {
      chunk += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    chunk += String.fromCharCode(v + 63);
    return chunk;
  };

  for (const point of points) {
    const lat = Math.round(point.latitude * 1e5);
    const lng = Math.round(point.longitude * 1e5);
    result += encodeValue(lat - lastLat);
    result += encodeValue(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }

  return result;
}
