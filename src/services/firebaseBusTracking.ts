import { onSnapshot, collection, query, where, getCountFromServer } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, fn } from './firebaseApp';
import { callCallableWithPolicy } from './callableClient';
import {
  ensureDriverAuthReady,
  isUnauthenticatedError,
  DRIVER_UNAUTHENTICATED_CODE,
  type DriverAuthLike,
} from './driverAuthReady';
import { DEMO_MODE, DEMO_BUS_ID, DEMO_PATH, DEMO_HEADINGS, DEMO_UPDATE_INTERVAL_MS, DEMO_SPEED_KMH, DEMO_ROUTE_ID, DEMO_CYCLE_LABEL } from '../demo/demoConfig';
import { translate } from './i18n';

// Se re-exportan para no romper los imports existentes desde este módulo.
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

class FirebaseBusTrackingService {
  private unsubscribes: Array<() => void> = [];
  private updateDriverLocationFn = httpsCallable(fn, 'updateDriverLocation');
  // Posición actual del bus demo (actualizada por startLocalSimulation).
  private demoBusLocation: { latitude: number; longitude: number } | null = null;
  // Callbacks que escuchan cambios en la posición del bus demo.
  private demoBusListeners: Array<(loc: { latitude: number; longitude: number } | null) => void> = [];

  /** Devuelve la posición actual del bus demo o null si no está en modo demo. */
  getDemoBusLocation(): { latitude: number; longitude: number } | null {
    return this.demoBusLocation;
  }

  /** Suscribirse a cambios de posición del bus demo. Solo útil en DEMO_MODE. */
  onDemoBusLocationChange(
    callback: (loc: { latitude: number; longitude: number } | null) => void
  ): () => void {
    this.demoBusListeners.push(callback);
    // Emitir posición actual inmediatamente
    callback(this.demoBusLocation);
    return () => {
      this.demoBusListeners = this.demoBusListeners.filter(cb => cb !== callback);
    };
  }

  private startLocalSimulation(callback: (buses: BusLocation[]) => void) {
    let idx = 0;

    const emit = () => {
      const totalPoints = DEMO_PATH.length;
      const point = DEMO_PATH[idx % totalPoints];
      const heading = DEMO_HEADINGS[idx % totalPoints] ?? 0;

      // Guardar posición para hooks de ETA
      this.demoBusLocation = { latitude: point.latitude, longitude: point.longitude };
      // Notificar a listeners de posición demo
      for (const listener of this.demoBusListeners) {
        listener(this.demoBusLocation);
      }

      callback([
        {
          busId: DEMO_BUS_ID,
          routeId: DEMO_ROUTE_ID,
          driverUid: 'demo-driver',
          latitude: point.latitude,
          longitude: point.longitude,
          heading,
          speed: DEMO_SPEED_KMH,
          status: 'active',
          isActive: true,
          busLabel: DEMO_CYCLE_LABEL,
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
    status: 'active' | 'inactive' | 'paused' = 'active',
    /**
     * Radio de incertidumbre del fix (m). El backend descarta los fixes imprecisos: sobre el
     * trazado de la ruta, un error grande desplaza el ETA o hace creer que el bus ya pasó.
     */
    accuracy?: number
  ) {
    if (DEMO_MODE) {
      // Demo usa simulación local en memoria vía onActiveBuses/startLocalSimulation.
      // Evitamos writes directos para no chocar con firestore.rules en entornos reales.
      return;
    }

    // La Cloud Function exige `request.auth`. Se garantiza que hay sesión lista (tolerando el
    // parpadeo transitorio de la persistencia RN) y se pre-calienta el token antes de invocar.
    await ensureDriverAuthReady(auth as unknown as DriverAuthLike);

    // Producción: actualización de posición vía Cloud Function (Admin SDK).
    // firestore.rules bloquea writes directos desde el cliente. Se enruta por la política de
    // reintentos, que además refresca el token de auth ante `functions/unauthenticated`
    // (token expirado durante un servicio largo) y reintenta.
    await callCallableWithPolicy(
      (data) => this.updateDriverLocationFn(data),
      { busId, routeId, latitude, longitude, heading, speed, status, busLabel: busId, accuracy },
      translate('system.locationUpdateFailed')
    );
  }

  onActiveBuses(
    callback: (buses: BusLocation[]) => void,
    onError?: (error: unknown) => void,
    options?: ActiveBusesOptions
  ) {
    if (DEMO_MODE) {
      return this.startLocalSimulation(callback);
    } else {
      // El filtro va en la consulta: Firestore cobra cada posición que entrega, así que quien mira
      // una ruta no debe recibir las demás.
      const q = options?.routeId
        ? query(collection(db, 'buses'), where('routeId', '==', options.routeId))
        : query(collection(db, 'buses'));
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

  /** Cuántos buses están en servicio, sin descargar sus posiciones. */
  async countActiveBuses(): Promise<number> {
    if (DEMO_MODE) return 1;
    const snapshot = await getCountFromServer(query(collection(db, 'buses'), where('isActive', '==', true)));
    return snapshot.data().count;
  }

  cleanup() {
    this.unsubscribes.forEach(u => u());
    this.unsubscribes = [];
  }
}

export default new FirebaseBusTrackingService();
