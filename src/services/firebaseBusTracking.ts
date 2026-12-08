// Rama demo: los buses son simulados. Nada se lee ni se escribe en Firebase.
import { busesOnPath, BUS_METERS_PER_SECOND } from '../demo/simulation';
import { DEMO_ROUTE_IDS, demoRoutePath } from '../demo/data';
import { isUnauthenticatedError, DRIVER_UNAUTHENTICATED_CODE } from './driverAuthReady';

export { isUnauthenticatedError, DRIVER_UNAUTHENTICATED_CODE };

export interface BusLocation {
  busId: string;
  routeId?: string;
  driverUid?: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  status?: 'active' | 'inactive' | 'paused';
  isActive?: boolean;
  busLabel?: string;
  updatedAt: number;
}

interface ActiveBusesOptions {
  routeId?: string;
  onlyActive?: boolean;
}

const UPDATE_INTERVAL_MS = 3000;

function fleet(routeId?: string): BusLocation[] {
  const now = Date.now();
  return (routeId ? [routeId] : DEMO_ROUTE_IDS).flatMap((id) =>
    busesOnPath(demoRoutePath(id), now).map((bus) => ({
      busId: `sim:${id}:${bus.index}`,
      routeId: id,
      latitude: bus.latitude,
      longitude: bus.longitude,
      speed: BUS_METERS_PER_SECOND * 3.6,
      status: 'active' as const,
      isActive: true,
      busLabel: `Bus ${bus.index + 1}`,
      updatedAt: now,
    }))
  );
}

function every(emit: () => void): () => void {
  emit();
  const handle = setInterval(emit, UPDATE_INTERVAL_MS);
  return () => clearInterval(handle);
}

const busTrackingService = {
  async sendDriverLocation(..._args: unknown[]) {},

  onActiveBuses(
    callback: (buses: BusLocation[]) => void,
    _onError?: (error: unknown) => void,
    options?: ActiveBusesOptions
  ) {
    return every(() => callback(fleet(options?.routeId)));
  },

  getBus(busId: string): BusLocation | null {
    return fleet(busId.split(':')[1]).find((bus) => bus.busId === busId) ?? null;
  },

  onBus(busId: string, callback: (bus: BusLocation) => void) {
    return every(() => {
      const bus = this.getBus(busId);
      if (bus) callback(bus);
    });
  },

  async countActiveBuses(): Promise<number> {
    return fleet().length;
  },

  cleanup() {},
};

export default busTrackingService;
