// Tests para eta.service — mockea axios (Google Routes + OSRM + Nominatim) y eta.repository.

const mockGetETAFromCache = jest.fn();
const mockSaveETAToCache = jest.fn().mockResolvedValue(undefined);
const mockGetDirectionsFromCache = jest.fn();
const mockSaveDirectionsToCache = jest.fn().mockResolvedValue(undefined);
const mockGetProviderUsage = jest.fn();
const mockIncrementProviderUsage = jest.fn().mockResolvedValue(undefined);

jest.mock("../modules/eta/eta.repository", () => ({
  getETAFromCache: (...args: unknown[]) => mockGetETAFromCache(...args),
  saveETAToCache: (...args: unknown[]) => mockSaveETAToCache(...args),
  getDirectionsFromCache: (...args: unknown[]) => mockGetDirectionsFromCache(...args),
  saveDirectionsToCache: (...args: unknown[]) => mockSaveDirectionsToCache(...args),
  getProviderUsage: (...args: unknown[]) => mockGetProviderUsage(...args),
  incrementProviderUsage: (...args: unknown[]) => mockIncrementProviderUsage(...args),
  usageDayKey: (ms: number) => new Date(ms).toISOString().slice(0, 10),
}));

const mockAxiosGet = jest.fn();
const mockAxiosPost = jest.fn();
jest.mock("axios", () => ({
  get: (...args: unknown[]) => mockAxiosGet(...args),
  post: (...args: unknown[]) => mockAxiosPost(...args),
}));

import { calculateETAService, getRouteDirectionsService } from "../modules/eta/eta.service";
import { HttpsError } from "firebase-functions/v2/https";
import { encodePolyline } from "../utils/polyline";

// ── Helpers ──────────────────────────────────────────────────────────────────

const okOsrmResponse = (distance = 1500, duration = 120, geometry = "_p~iF~ps|U") => ({
  data: {
    code: "Ok",
    routes: [{ distance, duration, geometry }],
  },
});

const okGoogleResponse = (durationSeconds = 180, staticSeconds = 120, distance = 1500) => ({
  data: {
    routes: [
      {
        duration: `${durationSeconds}s`,
        staticDuration: `${staticSeconds}s`,
        distanceMeters: distance,
        polyline: { encodedPolyline: "googlePolyline" },
      },
    ],
  },
});

const nominatimResult = (lat: string, lon: string, name = "David, Chiriquí") => ({
  data: [{ lat, lon, display_name: name, name }],
});

const busLocation = { latitude: 8.4333, longitude: -82.4333 };
const stopLocation = { latitude: 8.4400, longitude: -82.4300 };

/**
 * Trazado sintético en forma de U: baja por el oeste, cruza y sube por el este. Un ruteo libre
 * entre los dos brazos cortaría por el medio; el corredor obliga a recorrer toda la U.
 */
const U_ROUTE_POINTS = [
  ...Array.from({ length: 10 }, (_, i) => ({ latitude: 8.44 - i * 0.001, longitude: -82.44 })),
  ...Array.from({ length: 10 }, (_, i) => ({ latitude: 8.431, longitude: -82.44 + i * 0.001 })),
  ...Array.from({ length: 10 }, (_, i) => ({ latitude: 8.431 + i * 0.001, longitude: -82.431 })),
];
const U_ROUTE_POLYLINE = encodePolyline(U_ROUTE_POINTS);

/** Bus en el brazo oeste (inicio de la U) y parada en el brazo este (final). */
const uBus = U_ROUTE_POINTS[2];
const uStop = U_ROUTE_POINTS[26];

// ── calculateETAService ───────────────────────────────────────────────────────

describe("calculateETAService", () => {
  const originalApiKey = process.env.GOOGLE_ROUTES_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetETAFromCache.mockResolvedValue(null);
    mockGetProviderUsage.mockResolvedValue(0);
    delete process.env.GOOGLE_ROUTES_API_KEY;
  });

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env.GOOGLE_ROUTES_API_KEY;
    } else {
      process.env.GOOGLE_ROUTES_API_KEY = originalApiKey;
    }
  });

  it("retorna resultado del cache cuando está disponible", async () => {
    const cached = {
      durationSeconds: 90,
      durationText: "2 min",
      distanceMeters: 1200,
      distanceText: "1,2 km",
      polyline: "abc",
      startAddress: "lat1",
      endAddress: "lat2",
      source: "traffic",
      calculatedAtMs: 1,
    };
    mockGetETAFromCache.mockResolvedValueOnce(cached);

    const result = await calculateETAService({ busLocation, stopLocation });

    expect(result).toEqual(cached);
    expect(mockAxiosGet).not.toHaveBeenCalled();
    expect(mockAxiosPost).not.toHaveBeenCalled();
  });

  it("sin clave de tráfico cae en OSRM y marca source 'route'", async () => {
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(1500, 120));

    const result = await calculateETAService({ busLocation, stopLocation });

    expect(mockAxiosPost).not.toHaveBeenCalled();
    expect(mockAxiosGet).toHaveBeenCalledTimes(1);
    expect(mockAxiosGet.mock.calls[0][0]).toMatch(/\/route\/v1\/driving\//);
    expect(result.source).toBe("route");
    expect(result.durationSeconds).toBe(120);
    expect(result.distanceMeters).toBe(1500);
    expect(result.trafficFactor).toBe(1);
  });

  it("envía el corredor de la ruta como waypoints intermedios a Google", async () => {
    process.env.GOOGLE_ROUTES_API_KEY = "test-key";
    mockAxiosPost.mockResolvedValueOnce(okGoogleResponse(180, 120, 2400));

    const result = await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
      routeId: "route-u",
    });

    expect(mockAxiosPost).toHaveBeenCalledTimes(1);
    const [url, body, config] = mockAxiosPost.mock.calls[0];
    expect(url).toContain("routes.googleapis.com");
    expect(config.headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(config.headers["X-Goog-FieldMask"]).toContain("routes.staticDuration");
    expect(body.routingPreference).toBe("TRAFFIC_AWARE");

    // El corredor obliga a seguir la U: hay waypoints intermedios y arranca donde está el bus.
    expect(body.intermediates.length).toBeGreaterThan(2);
    expect(body.origin.location.latLng.latitude).toBeCloseTo(uBus.latitude, 5);
    expect(body.destination.location.latLng.longitude).toBeCloseTo(uStop.longitude, 5);
    // Google acepta como máximo 25 puntos por petición.
    expect(body.intermediates.length + 2).toBeLessThanOrEqual(25);

    expect(result.source).toBe("traffic");
    expect(result.durationSeconds).toBe(180);
    expect(result.freeFlowDurationSeconds).toBe(120);
    expect(result.trafficFactor).toBe(1.5);
  });

  it("marca busPassed cuando el bus ya rebasó la parada sobre el trazado", async () => {
    process.env.GOOGLE_ROUTES_API_KEY = "test-key";

    const result = await calculateETAService({
      busLocation: uStop,
      stopLocation: uBus,
      routePolyline: U_ROUTE_POLYLINE,
      routeId: "route-u",
    });

    expect(result.busPassed).toBe(true);
    expect(result.durationSeconds).toBe(0);
    expect(mockAxiosPost).not.toHaveBeenCalled();
    expect(mockAxiosGet).not.toHaveBeenCalled();
    expect(mockSaveETAToCache).not.toHaveBeenCalled();
  });

  it("degrada a OSRM cuando Google falla", async () => {
    process.env.GOOGLE_ROUTES_API_KEY = "test-key";
    mockAxiosPost.mockRejectedValueOnce(new Error("503"));
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(2000, 240));

    const result = await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
    });

    expect(result.source).toBe("route");
    expect(result.durationSeconds).toBe(240);
  });

  it("degrada a estimación geométrica cuando Google y OSRM fallan", async () => {
    process.env.GOOGLE_ROUTES_API_KEY = "test-key";
    mockAxiosPost.mockRejectedValueOnce(new Error("503"));
    mockAxiosGet.mockRejectedValueOnce(new Error("Network Error"));

    const result = await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
    });

    expect(result.source).toBe("estimate");
    expect(result.durationSeconds).toBeGreaterThan(0);
    expect(result.busPassed).toBe(false);
  });

  it("no llama a Google cuando la cuota diaria está agotada", async () => {
    process.env.GOOGLE_ROUTES_API_KEY = "test-key";
    mockGetProviderUsage.mockResolvedValueOnce(999999);
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(1000, 100));

    const result = await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
    });

    expect(mockAxiosPost).not.toHaveBeenCalled();
    expect(mockIncrementProviderUsage).not.toHaveBeenCalled();
    expect(result.source).toBe("route");
  });

  it("suma tiempo de detención por cada parada intermedia", async () => {
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(1500, 120));

    const result = await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
      stopsAheadCount: 3,
    });

    // 120 s de recorrido + 3 paradas × 20 s de detención.
    expect(result.durationSeconds).toBe(180);
  });

  it("formatea distancia y duración de forma legible", async () => {
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(2500, 4500));

    const result = await calculateETAService({ busLocation, stopLocation });

    expect(result.distanceText).toBe("2,5 km");
    expect(result.durationText).toBe("1 h 15 min");
  });

  it("guarda el resultado en cache con la clave del tramo de ruta", async () => {
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(1000, 90));

    await calculateETAService({
      busLocation: uBus,
      stopLocation: uStop,
      routePolyline: U_ROUTE_POLYLINE,
      routeId: "route-u",
    });

    expect(mockSaveETAToCache).toHaveBeenCalledWith(
      expect.objectContaining({
        routeId: "route-u",
        busAlongMeters: expect.any(Number),
        stopAlongMeters: expect.any(Number),
      }),
      expect.objectContaining({ durationSeconds: 90, source: "route" })
    );
  });

  it("ancla el resultado con el instante del cálculo", async () => {
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(1000, 90));
    const before = Date.now();

    const result = await calculateETAService({ busLocation, stopLocation });

    expect(result.calculatedAtMs).toBeGreaterThanOrEqual(before);
    expect(result.calculatedAtMs).toBeLessThanOrEqual(Date.now());
  });
});

// ── getRouteDirectionsService ─────────────────────────────────────────────────

describe("getRouteDirectionsService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("geocodifica origen y destino, luego llama a OSRM", async () => {
    // Primera llamada → geocode origen
    mockAxiosGet.mockResolvedValueOnce(
      nominatimResult("8.4333", "-82.4333", "Parque Cervantes, David")
    );
    // Segunda llamada → geocode destino
    mockAxiosGet.mockResolvedValueOnce(
      nominatimResult("8.4500", "-82.4100", "Romero Doleguita, David")
    );
    // Tercera llamada → OSRM route
    mockAxiosGet.mockResolvedValueOnce(okOsrmResponse(5000, 600, "routePolyline"));

    const result = await getRouteDirectionsService(
      "Parque Cervantes, David",
      "Romero Doleguita, David"
    );

    expect(mockAxiosGet).toHaveBeenCalledTimes(3);
    expect(result.polyline).toBe("routePolyline");
    expect(result.origin.address).toBe("Parque Cervantes, David");
    expect(result.destination.address).toBe("Romero Doleguita, David");
  });

  it("retorna coordenadas correctas de origen y destino", async () => {
    mockAxiosGet
      .mockResolvedValueOnce(nominatimResult("8.4333", "-82.4333", "Origen"))
      .mockResolvedValueOnce(nominatimResult("8.5000", "-82.5000", "Destino"))
      .mockResolvedValueOnce(okOsrmResponse());

    const result = await getRouteDirectionsService("Origen", "Destino");

    expect(result.origin.latitude).toBeCloseTo(8.4333);
    expect(result.origin.longitude).toBeCloseTo(-82.4333);
    expect(result.destination.latitude).toBeCloseTo(8.5);
    expect(result.destination.longitude).toBeCloseTo(-82.5);
  });

  it("lanza HttpsError cuando Nominatim no encuentra el origen", async () => {
    mockAxiosGet.mockResolvedValueOnce({ data: [] }); // sin resultados

    await expect(
      getRouteDirectionsService("Dirección inexistente XYZ", "Destino")
    ).rejects.toBeInstanceOf(HttpsError);
  });

  it("lanza HttpsError cuando Nominatim devuelve coordenadas inválidas", async () => {
    mockAxiosGet.mockResolvedValueOnce(
      nominatimResult("INVALID", "INVALID", "Lugar roto")
    );

    await expect(
      getRouteDirectionsService("Lugar roto", "Destino")
    ).rejects.toBeInstanceOf(HttpsError);
  });
});
