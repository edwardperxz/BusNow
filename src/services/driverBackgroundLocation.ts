import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import busTrackingService from './firebaseBusTracking';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';
import { translate } from './i18n';

/**
 * Rastreo de ubicación del conductor en SEGUNDO PLANO.
 *
 * Problema que resuelve: con `watchPositionAsync` la captura de ubicación es solo en primer
 * plano. Al apagar la pantalla o salir de la app, el runtime de JS se suspende y el servicio
 * del conductor se detiene. Aquí se usa `startLocationUpdatesAsync` + `TaskManager`, que en
 * Android levanta un *foreground service* con notificación persistente: el sistema mantiene el
 * proceso vivo con la pantalla apagada y la app en background. En iOS, `backgroundModes:
 * ["location"]` (app.json) + el indicador azul de fondo cumplen el mismo rol.
 *
 * La tarea corre en un contexto propio (posiblemente headless si el SO relanza la app), así que
 * NO puede leer el estado de React. Los datos que necesita para enviar la ubicación (bus y ruta)
 * se persisten en AsyncStorage al iniciar el servicio y se leen dentro de la tarea.
 */

export const DRIVER_LOCATION_TASK = 'busnow-driver-location-task';

const STORAGE_KEYS = {
  busId: 'driver.tracking.busId',
  routeId: 'driver.tracking.routeId',
  startedAt: 'driver.tracking.startedAt',
  lastSentAt: 'driver.tracking.lastSentAt',
} as const;

type DriverTrackingParams = {
  busId: string;
  routeId: string;
  /**
   * Ubicación inicial opcional. Si se provee, se envía de inmediato para que el bus aparezca al
   * instante en el mapa sin esperar la primera entrega de la tarea.
   */
  initialLocation?: {
    latitude: number;
    longitude: number;
    heading?: number;
    speed?: number;
  };
};

/**
 * Selecciona la ubicación más reciente y válida de un lote entregado por la tarea.
 * expo-location puede entregar varias ubicaciones acumuladas mientras el proceso estaba
 * suspendido; solo interesa la última posición conocida.
 */
function pickLatestLocation(locations: Location.LocationObject[]): Location.LocationObject | null {
  let latest: Location.LocationObject | null = null;
  for (const loc of locations) {
    if (!loc?.coords) continue;
    const { latitude, longitude } = loc.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (!latest || loc.timestamp >= latest.timestamp) {
      latest = loc;
    }
  }
  return latest;
}

// La tarea DEBE definirse a nivel de módulo (import time) para que quede registrada incluso
// cuando el SO relanza la app en modo headless para el foreground service.
TaskManager.defineTask(DRIVER_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[driverBackgroundLocation] Error en la tarea de ubicación:', error.message);
    return;
  }

  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
  if (!locations || locations.length === 0) {
    return;
  }

  const latest = pickLatestLocation(locations);
  if (!latest) {
    return;
  }

  try {
    const [busId, routeId, lastSentAtRaw] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.busId),
      AsyncStorage.getItem(STORAGE_KEYS.routeId),
      AsyncStorage.getItem(STORAGE_KEYS.lastSentAt),
    ]);

    if (!busId || !routeId) {
      // Sin contexto persistido no hay a dónde enviar: el servicio fue detenido.
      return;
    }

    // Throttle de red: aunque el SO entregue actualizaciones frecuentes, no se envía más rápido
    // que el intervalo configurado, para respetar el rate limit del backend.
    const now = latest.timestamp || Date.now();
    const lastSentAt = Number(lastSentAtRaw);
    if (
      Number.isFinite(lastSentAt) &&
      now - lastSentAt < RUNTIME_CONFIG.tracking.updateIntervalMs
    ) {
      return;
    }

    await busTrackingService.sendDriverLocation(
      busId,
      routeId,
      latest.coords.latitude,
      latest.coords.longitude,
      latest.coords.heading ?? undefined,
      latest.coords.speed != null ? latest.coords.speed * 3.6 : undefined,
      'active',
      latest.coords.accuracy ?? undefined
    );

    await AsyncStorage.setItem(STORAGE_KEYS.lastSentAt, String(now));
  } catch (err) {
    // No propagar: la tarea no debe crashear. `sendDriverLocation` ya reintenta con backoff y
    // refresca el token; un fallo puntual se recupera en la siguiente entrega de ubicación.
    console.warn('[driverBackgroundLocation] No se pudo enviar la ubicación en segundo plano:', err);
  }
});

/** True si la app corre en una plataforma con soporte de tarea en segundo plano (nativo). */
function isNativePlatform(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * True si la app corre dentro de Expo Go (el cliente de la App Store / Play Store) en lugar de un
 * dev client o un build propio.
 *
 * Importa porque Expo Go es un binario nativo prefabricado: ignora los config plugins de
 * `app.json`, así que su Info.plist no trae `NSLocationAlwaysAndWhenInUseUsageDescription` ni
 * declara el foreground service de Android. Sí trae `expo-task-manager`, y ahí estaba el fallo:
 * `TaskManager.isAvailableAsync()` devuelve `true` en Expo Go, la app creía tener soporte de fondo
 * y `requestBackgroundPermissionsAsync()` reventaba con `ERR_LOCATION_INFO_PLIST`. La
 * disponibilidad del módulo no dice nada sobre los permisos declarados: hay que mirar el entorno.
 */
export function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/**
 * True si el entorno de ejecución soporta rastreo en segundo plano (TaskManager + foreground
 * service). Es FALSO en web y en Expo Go, y VERDADERO en un dev client / build propio. La UI usa
 * esto para decidir entre el flujo de fondo real y una degradación a primer plano.
 */
export async function isBackgroundTrackingSupported(): Promise<boolean> {
  if (!isNativePlatform() || isExpoGo()) {
    return false;
  }
  try {
    return await TaskManager.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Solicita los permisos necesarios para rastrear en segundo plano.
 * Devuelve el estado para que la UI decida cómo comunicarlo al conductor.
 */
export async function requestTrackingPermissions(): Promise<{
  foreground: boolean;
  background: boolean;
}> {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== 'granted') {
    return { foreground: false, background: false };
  }

  // El permiso de background ("Permitir siempre") es obligatorio en Android 10+ para seguir
  // recibiendo ubicación con la app en segundo plano / pantalla apagada.
  //
  // Va en try/catch porque esta llamada NO falla devolviendo un status: lanza
  // `ERR_LOCATION_INFO_PLIST` si el binario nativo no declara la clave de uso correspondiente.
  // Un conductor no debe ver un error de consola por eso; se trata como "sin permiso de fondo" y
  // el llamador degrada a primer plano.
  try {
    const background = await Location.requestBackgroundPermissionsAsync();
    return { foreground: true, background: background.status === 'granted' };
  } catch {
    return { foreground: true, background: false };
  }
}

/** Marca de tiempo (ms) en que arrancó el servicio actual, o null si no hay servicio activo. */
export async function getTrackingStartedAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.startedAt);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** True si la tarea de ubicación en segundo plano ya está corriendo. */
export async function isBackgroundTrackingActive(): Promise<boolean> {
  if (!isNativePlatform()) {
    return false;
  }
  try {
    return await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK);
  } catch {
    return false;
  }
}

/**
 * Inicia el rastreo en segundo plano. Persiste el contexto (bus/ruta) y arranca el foreground
 * service. Idempotente: si ya estaba activo, reinicia con los nuevos parámetros.
 */
export async function startBackgroundTracking(params: DriverTrackingParams): Promise<void> {
  if (!isNativePlatform()) {
    // En web no hay tarea en segundo plano; el llamador mantiene el watch de primer plano.
    return;
  }

  const startedAt = Date.now();
  await Promise.all([
    AsyncStorage.setItem(STORAGE_KEYS.busId, params.busId),
    AsyncStorage.setItem(STORAGE_KEYS.routeId, params.routeId),
    AsyncStorage.setItem(STORAGE_KEYS.startedAt, String(startedAt)),
    AsyncStorage.removeItem(STORAGE_KEYS.lastSentAt),
  ]);

  // Si por alguna razón ya había una tarea previa, detenerla antes de arrancar de nuevo.
  if (await isBackgroundTrackingActive()) {
    try {
      await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
    } catch {
      // Ignorar: se vuelve a arrancar abajo.
    }
  }

  await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
    // BestForNavigation en lugar de High: el ETA se calcula proyectando el bus sobre el trazado de
    // la ruta, así que unos metros de error desplazan el tiempo estimado (o hacen creer que el bus
    // ya pasó la parada). El consumo extra lo asume el bus, que va conectado a corriente.
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: RUNTIME_CONFIG.tracking.updateIntervalMs,
    distanceInterval: RUNTIME_CONFIG.tracking.minDistanceMeters,
    // No pausar automáticamente: un bus detenido en un semáforo debe seguir reportando.
    pausesUpdatesAutomatically: false,
    // iOS: mantener el indicador azul de ubicación en segundo plano (requerido por App Store).
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.AutomotiveNavigation,
    // Android: foreground service con notificación persistente. Es lo que mantiene el proceso
    // vivo con la pantalla apagada y la app en segundo plano.
    foregroundService: {
      notificationTitle: translate('system.serviceActiveTitle'),
      notificationBody: translate('system.serviceActiveBody'),
      notificationColor: '#2C3E50',
    },
  });

  // Envío inmediato para feedback instantáneo. Se marca `lastSentAt` para que la tarea respete
  // el throttle y no reenvíe de inmediato.
  if (params.initialLocation) {
    try {
      await busTrackingService.sendDriverLocation(
        params.busId,
        params.routeId,
        params.initialLocation.latitude,
        params.initialLocation.longitude,
        params.initialLocation.heading,
        params.initialLocation.speed,
        'active'
      );
      await AsyncStorage.setItem(STORAGE_KEYS.lastSentAt, String(Date.now()));
    } catch (err) {
      console.warn('[driverBackgroundLocation] Falló el envío inicial de ubicación:', err);
    }
  }
}

/**
 * Detiene el rastreo en segundo plano y limpia el contexto persistido.
 * `finalLocation` (opcional) permite enviar una última señal de "inactive" para que el bus
 * desaparezca del mapa de inmediato.
 */
export async function stopBackgroundTracking(finalLocation?: {
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  authExpired?: boolean;
}): Promise<void> {
  const [busId, routeId] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.busId),
    AsyncStorage.getItem(STORAGE_KEYS.routeId),
  ]);

  if (isNativePlatform()) {
    try {
      if (await isBackgroundTrackingActive()) {
        await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
      }
    } catch (err) {
      console.warn('[driverBackgroundLocation] No se pudo detener la tarea de ubicación:', err);
    }
  }

  // Señal final de "inactive" solo si hay contexto y sesión vigente.
  if (busId && routeId && finalLocation && !finalLocation.authExpired) {
    try {
      await busTrackingService.sendDriverLocation(
        busId,
        routeId,
        finalLocation.latitude,
        finalLocation.longitude,
        finalLocation.heading,
        finalLocation.speed,
        'inactive'
      );
    } catch (err) {
      console.warn('[driverBackgroundLocation] No se pudo enviar la señal de inactivo:', err);
    }
  }

  await Promise.all([
    AsyncStorage.removeItem(STORAGE_KEYS.busId),
    AsyncStorage.removeItem(STORAGE_KEYS.routeId),
    AsyncStorage.removeItem(STORAGE_KEYS.startedAt),
    AsyncStorage.removeItem(STORAGE_KEYS.lastSentAt),
  ]);
}
