import { RouteAnchorPoint, RouteData, RouteStop } from '../../routes/types';
import { decodePolyline } from '../../../utils/polyline';
import { MapCoordinate, RoutePoint } from '../types';
import { translate } from '../../../services/i18n';

export type RoutePathSource = 'geometry-polyline' | 'anchor-points' | 'stops' | 'empty';

export interface RouteMapShape {
  coordinates: MapCoordinate[];
  source: RoutePathSource;
  origin: RoutePoint | null;
  destination: RoutePoint | null;
}

function isValidCoordinate(value: unknown): value is MapCoordinate {
  const coordinate = value as { latitude?: number; longitude?: number } | null;
  return (
    coordinate !== null &&
    typeof coordinate === 'object' &&
    Number.isFinite(coordinate.latitude) &&
    Number.isFinite(coordinate.longitude)
  );
}

function uniqueCoordinates(coordinates: MapCoordinate[]) {
  const seen = new Set<string>();
  return coordinates.filter((coordinate) => {
    const key = `${coordinate.latitude.toFixed(6)},${coordinate.longitude.toFixed(6)}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function sortAnchorPoints(anchorPoints: RouteAnchorPoint[] = []) {
  return [...anchorPoints].sort((a, b) => a.order - b.order);
}

function sortStops(stops: RouteStop[] = []) {
  return [...stops].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function toRoutePoint(label: string, coordinate: MapCoordinate): RoutePoint {
  return {
    latitude: coordinate.latitude,
    longitude: coordinate.longitude,
    address: label,
  };
}

function resolveEndpoints(route: RouteData, fallbackPath: MapCoordinate[]) {
  const sortedAnchors = sortAnchorPoints(route.anchorPoints ?? []);
  const startAnchor = sortedAnchors.find((point) => point.kind === 'start');
  const endAnchor = sortedAnchors.find((point) => point.kind === 'end');

  if (startAnchor && endAnchor && isValidCoordinate(startAnchor.coordinates) && isValidCoordinate(endAnchor.coordinates)) {
    return {
      origin: toRoutePoint(startAnchor.label || route.startPoint || translate('system.origin'), startAnchor.coordinates),
      destination: toRoutePoint(endAnchor.label || route.endPoint || translate('system.destination'), endAnchor.coordinates),
    };
  }

  const sortedRouteStops = sortStops(route.stops ?? []);
  const firstStop = sortedRouteStops[0];
  const lastStop = sortedRouteStops[sortedRouteStops.length - 1];

  if (firstStop && lastStop && isValidCoordinate(firstStop.coordinates) && isValidCoordinate(lastStop.coordinates)) {
    return {
      origin: toRoutePoint(firstStop.name || route.startPoint || translate('system.origin'), firstStop.coordinates),
      destination: toRoutePoint(lastStop.name || route.endPoint || translate('system.destination'), lastStop.coordinates),
    };
  }

  if (fallbackPath.length >= 2) {
    return {
      origin: toRoutePoint(route.startPoint || route.origin || translate('system.origin'), fallbackPath[0]),
      destination: toRoutePoint(route.endPoint || route.destination || translate('system.destination'), fallbackPath[fallbackPath.length - 1]),
    };
  }

  return { origin: null, destination: null };
}

function resolvePath(route: RouteData): { coordinates: MapCoordinate[]; source: RoutePathSource } {
  const encodedPolyline = String(route.geometryPolyline ?? '').trim();
  if (encodedPolyline) {
    try {
      const polylineCoordinates = uniqueCoordinates(decodePolyline(encodedPolyline).filter(isValidCoordinate));
      if (polylineCoordinates.length >= 2) {
        return { coordinates: polylineCoordinates, source: 'geometry-polyline' };
      }
    } catch {
      // Si la polyline no es válida, continuamos con los puntos de Firestore.
    }
  }

  const anchorCoordinates = uniqueCoordinates(
    sortAnchorPoints(route.anchorPoints ?? [])
      .map((anchor) => anchor.coordinates)
      .filter(isValidCoordinate)
  );

  if (anchorCoordinates.length >= 2) {
    return { coordinates: anchorCoordinates, source: 'anchor-points' };
  }

  const stopCoordinates = uniqueCoordinates(
    sortStops(route.stops ?? [])
      .map((stop) => stop.coordinates)
      .filter(isValidCoordinate)
  );

  if (stopCoordinates.length >= 2) {
    return { coordinates: stopCoordinates, source: 'stops' };
  }

  return { coordinates: [], source: 'empty' };
}

export function buildRouteMapShape(route: RouteData): RouteMapShape {
  const { coordinates, source } = resolvePath(route);
  const { origin, destination } = resolveEndpoints(route, coordinates);
  return { coordinates, source, origin, destination };
}
