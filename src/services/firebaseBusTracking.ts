import { onSnapshot, collection, query } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, fn } from './firebaseApp';
import { DEMO_MODE, DEMO_BUS_ID, DEMO_PATH, DEMO_UPDATE_INTERVAL_MS, DEMO_SPEED_KMH, DEMO_ROUTE_ID } from '../demo/demoConfig';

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

class FirebaseBusTrackingService {
  private unsubscribes: Array<() => void> = [];
  private updateDriverLocationFn = httpsCallable(fn, 'updateDriverLocation');

  private startLocalSimulation(callback: (buses: BusLocation[]) => void) {
    let idx = 0;

    const emit = () => {
      const point = DEMO_PATH[idx % DEMO_PATH.length];
      callback([
        {
          busId: DEMO_BUS_ID,
          routeId: DEMO_ROUTE_ID,
          driverUid: 'demo-driver',
          latitude: point.latitude,
          longitude: point.longitude,
          heading: 90,
          speed: DEMO_SPEED_KMH,
          status: 'active',
          isActive: true,
          busLabel: DEMO_BUS_ID,
          updatedAt: Date.now(),
        },
      ]);
      idx += 1;
    };

    emit();
    const handle = setInterval(emit, DEMO_UPDATE_INTERVAL_MS);

    const unsubscribe = () => clearInterval(handle);
    this.unsubscribes.push(unsubscribe);
    return unsubscribe;
  }

  async sendDriverLocation(
    busId: string,
    routeId: string,
    latitude: number,
    longitude: number,
    heading?: number,
    speed?: number,
    status: 'active' | 'inactive' | 'paused' = 'active'
  ) {
    if (DEMO_MODE) {
      // Demo usa simulación local en memoria vía onActiveBuses/startLocalSimulation.
      // Evitamos writes directos para no chocar con firestore.rules en entornos reales.
      return;
    }

    // Producción: actualización de posición vía Cloud Function (Admin SDK).
    // firestore.rules bloquea writes directos desde el cliente.
    await this.updateDriverLocationFn({ busId, routeId, latitude, longitude, heading, speed, status, busLabel: busId });
  }

  onActiveBuses(
    callback: (buses: BusLocation[]) => void,
    onError?: (error: unknown) => void,
    options?: ActiveBusesOptions
  ) {
    if (DEMO_MODE) {
      return this.startLocalSimulation(callback);
    } else {
      const q = query(collection(db, 'buses'));
      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const list: BusLocation[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const latitude = Number(data.latitude);
            const longitude = Number(data.longitude);

            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
              return;
            }

            const status = data.status as BusLocation['status'];
            const isActive = data.isActive !== false && status !== 'inactive';

            if (options?.routeId && data.routeId !== options.routeId) {
              return;
            }

            if (options?.onlyActive !== false && !isActive) {
              return;
            }

            list.push({
              busId: data.busId || docSnap.id,
              routeId: data.routeId,
              driverUid: data.driverUid,
              latitude,
              longitude,
              heading: data.heading,
              speed: data.speed,
              status,
              isActive,
              busLabel: data.busLabel,
              updatedAt: Number.isFinite(Number(data.updatedAt)) ? Number(data.updatedAt) : Date.now(),
            });
          });
          callback(list);
        },
        (error) => {
          onError?.(error);
        }
      );
      this.unsubscribes.push(unsubscribe);
      return unsubscribe;
    }
  }

  cleanup() {
    this.unsubscribes.forEach(u => u());
    this.unsubscribes = [];
  }
}

export default new FirebaseBusTrackingService();
