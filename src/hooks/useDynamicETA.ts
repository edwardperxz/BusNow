import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../services/firebaseApp';
import busTrackingService from '../services/firebaseBusTracking';
import { calculateEta } from '../services/mapProviders';
import { useAuth } from '../context/AuthContext';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';
import { haversineDistanceMeters } from '../utils/geo';
import { getDeviceId } from '../utils/deviceId';
import { DEMO_MODE, ENABLE_TEST_FEATURES } from '../demo/demoConfig';

interface LocationCoord {
  latitude: number;
  longitude: number;
}

interface ETAData {
  durationSeconds: number;
  durationText: string;
  distanceMeters: number;
  distanceText: string;
  polyline: string;
  startAddress?: string;
  endAddress?: string;
  // Para colorear el ETA por tráfico (solo si la Cloud Function actualizada los devuelve).
  freeFlowDurationSeconds?: number;
  trafficFactor?: number;
  /** Origen del cálculo; la UI lo traduce a un indicador de confianza. */
  source?: 'traffic' | 'route' | 'estimate';
  /**
   * Instante en que el SERVIDOR midió la duración. Es el ancla de la cuenta atrás: sin él,
   * el tiempo mostrado se desplazaría con cada segundo que pasa.
   */
  anchorMs: number;
  /** Bus y parada para los que se calculó: evita enseñar el ETA de la selección anterior. */
  targetKey: string;
}

interface Params {
  busId: string;
  stopLocation: LocationCoord | null;
  enabled?: boolean;
  /** Segundos sin actualizar antes de marcar el ETA como obsoleto (default: 30) */
  staleAfterSeconds?: number;
  /**
   * Cuando la pantalla ya descuenta la consulta de prueba del invitado por acción del usuario
   * (p. ej. ETAPanel al iniciar el seguimiento de una ruta), se pasa `true` para que las
   * actualizaciones en vivo del bus no vuelvan a consumir cupo y se cuente doble.
   */
  skipUsageConsumption?: boolean;
  /**
   * Trazado de la ruta activa. Sin él el backend rutea libremente bus→parada, que en una ruta con
   * vueltas o sentidos únicos no es el camino que el bus puede seguir.
   */
  routePolyline?: string;
  /** Paradas de la ruta entre el bus y la parada de abordaje. */
  stopsAheadCount?: number;
  routeId?: string;
}

/**
 * Cadencia de recálculo según lo que falta: barata cuando el bus está lejos, frecuente cuando ya
 * está encima y equivocarse cuesta perder el bus.
 */
function recalcIntervalFor(remainingSeconds: number | null): number {
  const { recalcFarMs, recalcMidMs, recalcNearMs } = RUNTIME_CONFIG.eta;
  if (remainingSeconds === null) return recalcMidMs;
  if (remainingSeconds > 600) return recalcFarMs;
  if (remainingSeconds > 180) return recalcMidMs;
  return recalcNearMs;
}

export function useDynamicETA({
  busId,
  stopLocation,
  enabled = true,
  staleAfterSeconds = 30,
  skipUsageConsumption = false,
  routePolyline,
  stopsAheadCount,
  routeId,
}: Params) {
  const { loading: authLoading, profile, isAnonymous, user } = useAuth();
  const [eta, setEta] = useState<ETAData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  /** El bus rebasó la parada (lo determina el servidor sobre el trazado, no un temporizador). */
  const [busPassedKey, setBusPassedKey] = useState<string | null>(null);
  const targetKey = `${busId}|${stopLocation?.latitude}|${stopLocation?.longitude}`;
  /** El último reporte del bus es demasiado viejo para calcular nada honesto. */
  const [busFixStale, setBusFixStale] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  // Pausa las suscripciones/recalcs cuando la app no está en primer plano.
  const [appActive, setAppActive] = useState(() => AppState.currentState !== 'background');
  const lastRequest = useRef<number>(0);
  const lastSuccess = useRef<number>(0);
  const lastBusLocation = useRef<LocationCoord | null>(null);
  /** Último reporte conocido del bus, con su marca de tiempo, para el refresco periódico. */
  const latestBusFix = useRef<{ location: LocationCoord; reportedAtMs: number } | null>(null);
  const requestVersion = useRef(0);
  const staleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state !== 'background');
    });
    return () => sub.remove();
  }, []);

  const scheduleStaleCheck = useCallback(() => {
    if (staleTimer.current) clearTimeout(staleTimer.current);
    setIsStale(false);
    staleTimer.current = setTimeout(() => {
      setIsStale(true);
    }, staleAfterSeconds * 1000);
  }, [staleAfterSeconds]);

  const calculate = useCallback(async (busLoc: LocationCoord, force = false) => {
    if (!stopLocation || authLoading) return;

    const isGuestUsage = Boolean(isAnonymous || (!user?.uid && !profile?.uid));
    // Para invitados se usa el deviceId como clave de uso: así no comparten el cupo 'anonymous'.
    const usageUserKey = profile?.uid || user?.uid || deviceId;

    const previousBusLoc = lastBusLocation.current;
    const movedMeters = previousBusLoc ? haversineDistanceMeters(previousBusLoc, busLoc) : Number.POSITIVE_INFINITY;

    // Modo anclado: con un ETA vigente no se vuelve a llamar al backend hasta que venza el
    // intervalo adaptativo o el bus se desvíe más de `etaRecalcDistanceMeters`.
    // Entre recálculos la UI descuenta el tiempo localmente (TripSheetEtaHeader/ETAPanel).
    // `force` (refresco manual del usuario) omite el gate de anclado.
    const hasAnchor = !force && lastSuccess.current > 0 && eta?.targetKey === targetKey;
    if (hasAnchor) {
      const timeSinceSuccess = Date.now() - lastSuccess.current;
      const remaining = eta
        ? Math.max(0, eta.durationSeconds - Math.floor((Date.now() - eta.anchorMs) / 1000))
        : null;
      const dueForRecalc = timeSinceSuccess >= recalcIntervalFor(remaining);
      const movedFar = movedMeters >= RUNTIME_CONFIG.eta.etaRecalcDistanceMeters;
      if (!dueForRecalc && !movedFar) {
        return;
      }
    }

    lastBusLocation.current = busLoc;

    // Debounce simple para no spamear la función
    const now = Date.now();
    if (now - lastRequest.current < RUNTIME_CONFIG.eta.minRequestIntervalMs) return;
    lastRequest.current = now;
    const currentVersion = ++requestVersion.current;

    setLoading(true);
    setError(null);

    // Los reintentos transitorios (timeout/red) los gestiona `callableClient`; aquí
    // se hace una sola llamada para no multiplicar invocaciones facturables.
    try {
      const data = await calculateEta({
        busLocation: busLoc,
        stopLocation,
        routePolyline,
        stopsAheadCount,
        routeId,
        userKey: usageUserKey,
        isGuest: isGuestUsage,
        skipUsageConsumption,
      });

      if (data?.usageBlocked || !data?.ok || !data.eta) {
        const usageMessage = data?.usageStatus?.message || 'No se pudo calcular el tiempo de llegada en este momento.';
        setEta(null);
        setError(usageMessage);
        setLoading(false);
        return;
      }

      if (currentVersion !== requestVersion.current) {
        return;
      }

      if (data.eta.busPassed) {
        // El servidor determinó por el trazado que el bus ya dejó atrás la parada.
        setBusPassedKey(targetKey);
        setEta(null);
        lastSuccess.current = Date.now();
        setLastUpdatedAt(lastSuccess.current);
        setLoading(false);
        return;
      }

      setBusPassedKey(null);
      setEta({
        targetKey,
        durationSeconds: data.eta.durationSeconds,
        durationText: data.eta.durationText,
        distanceMeters: data.eta.distanceMeters,
        distanceText: data.eta.distanceText,
        polyline: data.eta.polyline,
        startAddress: data.eta.startAddress || 'Posición del bus',
        endAddress: data.eta.endAddress || 'Destino',
        freeFlowDurationSeconds: data.eta.freeFlowDurationSeconds,
        trafficFactor: data.eta.trafficFactor,
        source: data.eta.source,
        // El servidor puede haber servido un resultado de caché de hace unos segundos: se respeta
        // su ancla para que la cuenta atrás descuente también ese tiempo.
        anchorMs: data.eta.calculatedAtMs ?? Date.now(),
      });
      lastSuccess.current = Date.now();
      setLastUpdatedAt(lastSuccess.current);
      scheduleStaleCheck();
      setLoading(false);
    } catch (e: any) {
      // Fallo tras los reintentos del callable — mantener el último ETA conocido y marcar obsoleto.
      if (currentVersion !== requestVersion.current) {
        return;
      }

      const rawMessage = String(e?.message || '').toLowerCase();
      const code = String(e?.code || '');
      console.warn('useDynamicETA fallo al calcular ETA:', code || e?.message);
      const message = rawMessage.includes('unauthenticated')
        ? 'No se pudo validar la sesión. Intenta nuevamente en unos segundos.'
        : code === 'functions/permission-denied'
          ? 'No se pudo obtener el tiempo de llegada. Inténtalo más tarde.'
        : code === 'client/timeout'
          ? 'La conexión tardó demasiado. Verifica tu red e intenta de nuevo.'
        : (e?.message || 'No se pudo calcular el tiempo de llegada. Inténtalo de nuevo.');

      setError(message);
      if (eta !== null) {
        setIsStale(true);
      }
      setLoading(false);
    }
  }, [
    stopLocation,
    scheduleStaleCheck,
    eta,
    authLoading,
    isAnonymous,
    profile?.uid,
    user?.uid,
    deviceId,
    skipUsageConsumption,
    routePolyline,
    stopsAheadCount,
    routeId,
    targetKey,
  ]);

  useEffect(() => {
    if (!enabled || !appActive || !busId || !stopLocation || authLoading) return;

    // Modo demo: usar la posición local del bus simulado en lugar de Firestore.
    if (DEMO_MODE || ENABLE_TEST_FEATURES) {
      const demoLocation = busTrackingService.getDemoBusLocation();
      if (demoLocation) {
        calculate(demoLocation);
      }
      const unsub = busTrackingService.onDemoBusLocationChange((loc) => {
        if (loc) {
          latestBusFix.current = { location: loc, reportedAtMs: Date.now() };
          calculate(loc);
        }
      });
      return () => {
        unsub();
        requestVersion.current += 1;
        if (staleTimer.current) clearTimeout(staleTimer.current);
      };
    }

    // Producción: suscribirse a Firestore.
    const ref = doc(db, 'buses', busId);
    const unsub = onSnapshot(ref, (snap) => {
      const data = snap.data();
      if (data?.latitude && data?.longitude) {
        const fix = { latitude: data.latitude, longitude: data.longitude };
        latestBusFix.current = { location: fix, reportedAtMs: Number(data.updatedAt) || Date.now() };
        calculate(fix);
      }
    });

    return () => {
      unsub();
      requestVersion.current += 1;
      if (staleTimer.current) clearTimeout(staleTimer.current);
    };
  }, [busId, enabled, appActive, stopLocation, calculate, authLoading]);

  /**
   * Refresco vivo: un bus detenido en un semáforo no genera snapshots de Firestore, así que sin
   * este latido la cuenta atrás llegaría a cero y la pantalla daría por perdido un bus que sigue
   * en camino. El gate adaptativo de `calculate` decide si la llamada procede o se descarta.
   */
  useEffect(() => {
    if (!enabled || !appActive || !stopLocation || authLoading) return;

    const timer = setInterval(() => {
      const fix = latestBusFix.current;
      if (!fix) return;

      const fixAgeMs = Date.now() - fix.reportedAtMs;
      if (fixAgeMs > RUNTIME_CONFIG.eta.staleBusFixMs) {
        // Posición demasiado vieja: recalcular sobre ella daría un número inventado.
        setBusFixStale(true);
        return;
      }

      setBusFixStale(false);
      void calculate(fix.location);
    }, 5000);

    return () => clearInterval(timer);
  }, [enabled, appActive, stopLocation, authLoading, calculate]);

  const refetch = useCallback(async () => {
    if (!busId || !stopLocation) return;

    // Modo demo: usar posición local directamente
    if (DEMO_MODE || ENABLE_TEST_FEATURES) {
      const demoLocation = busTrackingService.getDemoBusLocation();
      if (demoLocation) {
        await calculate(demoLocation, true);
      }
      return;
    }

    try {
      const ref = doc(db, 'buses', busId);
      const snap = await getDoc(ref);
      const d = snap.data();
      if (d?.latitude && d?.longitude) {
        const fix = { latitude: d.latitude, longitude: d.longitude };
        latestBusFix.current = { location: fix, reportedAtMs: Number(d.updatedAt) || Date.now() };
        await calculate(fix, true);
      }
    } catch (e) {
      // noop — error ya gestionado en calculate
    }
  }, [busId, stopLocation, calculate]);

  return {
    eta: eta?.targetKey === targetKey ? eta : null,
    loading,
    error,
    isStale,
    lastUpdatedAt,
    refetch,
    busPassed: busPassedKey === targetKey,
    busFixStale,
  };
}
