// Plantilla versionada del modo demo.
//
// `src/demo/demoConfig.ts` está en .gitignore porque el dataset real de la ruta no se publica.
// El hook `postinstall` (scripts/ensure-demo-config.js) copia este archivo a `demoConfig.ts`
// cuando no existe, para que un clon limpio compile. Sin datos de ruta, el modo demo queda
// desactivado y la app funciona con los buses reales de Firestore.
//
// Para trabajar con una ruta de demo: edita tu `demoConfig.ts` local (nunca este archivo)
// y rellena `polyline`, `DEMO_ROUTE_ID` y `DEMO_STOPS`.

// ---------------------------------------------------------------------------
// Activación modo demo
// ---------------------------------------------------------------------------
const productionTestFlag = process.env.EXPO_PUBLIC_ENABLE_TEST_FEATURES === 'true';
export const ENABLE_TEST_FEATURES: boolean = !__DEV__ && productionTestFlag;

// Reusa la variable de entorno del tracking real (default 5s)
export const DEMO_UPDATE_INTERVAL_MS: number = Number(process.env.EXPO_PUBLIC_LOCATION_UPDATE_INTERVAL || 5000);

// ---------------------------------------------------------------------------
// Datos de la ruta de demo (vacíos en la plantilla)
// ---------------------------------------------------------------------------
const polyline = '';

// Inline polyline decode (no depende de imports para este archivo local)
function decodePolyline(encoded: string): { latitude: number; longitude: number }[] {
  const poly: { latitude: number; longitude: number }[] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    poly.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }

  return poly;
}

// Calcular heading entre dos puntos (grados desde norte, sentido horario)
function calcHeading(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const toDeg = (x: number) => (x * 180) / Math.PI;

  const dLon = toRad(to.longitude - from.longitude);
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  let heading = toDeg(Math.atan2(y, x));
  heading = (heading + 360) % 360;
  return heading;
}

const decodedPath = decodePolyline(polyline);

// Muestrear para reducir puntos manteniendo fluidez (cada 2)
const SAMPLE_EVERY = 2;
const sampledPath = decodedPath.filter((_, i) => i % SAMPLE_EVERY === 0);
// Incluir siempre el último punto
if (decodedPath.length > 0 && sampledPath[sampledPath.length - 1] !== decodedPath[decodedPath.length - 1]) {
  sampledPath.push(decodedPath[decodedPath.length - 1]);
}

// Ciclo ida y vuelta: al terminar, el índice vuelve a 0 y reinicia
const forwardPath = sampledPath;
const reversePath = [...sampledPath].reverse();

export const DEMO_PATH: { latitude: number; longitude: number }[] = [
  ...forwardPath.map((p) => ({ ...p })),
  ...reversePath.map((p) => ({ ...p })),
];

export const DEMO_HEADINGS: number[] = DEMO_PATH.map((point, i) => {
  const next = DEMO_PATH[(i + 1) % DEMO_PATH.length];
  return calcHeading(point, next);
});

export type LatLng = { latitude: number; longitude: number };

// Metadatos de la ruta
export const DEMO_BUS_ID = 'demo-bus';
export const DEMO_ROUTE_ID = '';
export const DEMO_SPEED_KMH = 35;

// Paradas de la ruta de demo, ordenadas
export const DEMO_STOPS: { order: number; name: string; lat: number; lng: number }[] = [];

export const DEMO_CYCLE_LABEL = 'Ruta de demo (ida y vuelta)';

// Sin trayecto no hay nada que simular: el modo demo se apaga solo.
export const DEMO_MODE: boolean =
  ENABLE_TEST_FEATURES &&
  (process.env.EXPO_PUBLIC_DEMO_MODE || 'false') === 'true' &&
  DEMO_PATH.length > 0;
