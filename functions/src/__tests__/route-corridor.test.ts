// Tests de la geometría del corredor: proyección, recorte y submuestreo.
// Todo es matemática pura, sin red ni Firestore.

import {
  downsample,
  haversineDistanceMeters,
  polylineLengthMeters,
  projectOntoPolyline,
  sliceBetween,
} from "../modules/eta/route-corridor";

/** Tramo recto hacia el este a lo largo del paralelo 8.43, un punto cada ~110 m. */
const straightLine = Array.from({ length: 21 }, (_, i) => ({
  latitude: 8.43,
  longitude: -82.44 + i * 0.001,
}));

describe("projectOntoPolyline", () => {
  it("devuelve la distancia recorrida a lo largo del trazado", () => {
    const projection = projectOntoPolyline({ latitude: 8.43, longitude: -82.435 }, straightLine);

    expect(projection).not.toBeNull();
    expect(projection!.distanceMeters).toBeLessThan(5);
    // 5 puntos × ~110 m.
    expect(projection!.alongMeters).toBeGreaterThan(500);
    expect(projection!.alongMeters).toBeLessThan(600);
  });

  it("mide la separación perpendicular de un punto fuera del trazado", () => {
    const projection = projectOntoPolyline({ latitude: 8.435, longitude: -82.435 }, straightLine);

    expect(projection!.distanceMeters).toBeGreaterThan(500);
  });

  it("ordena bus y parada por su posición sobre el trazado", () => {
    const behind = projectOntoPolyline({ latitude: 8.43, longitude: -82.438 }, straightLine)!;
    const ahead = projectOntoPolyline({ latitude: 8.43, longitude: -82.432 }, straightLine)!;

    expect(behind.alongMeters).toBeLessThan(ahead.alongMeters);
  });

  it("devuelve null con un trazado vacío", () => {
    expect(projectOntoPolyline({ latitude: 8.43, longitude: -82.44 }, [])).toBeNull();
  });
});

describe("sliceBetween", () => {
  it("recorta exactamente el tramo pedido", () => {
    const slice = sliceBetween(straightLine, 500, 1500);

    expect(slice.length).toBeGreaterThanOrEqual(2);
    // El recorte arranca y termina en los puntos exactos, no en los vértices más cercanos.
    expect(polylineLengthMeters(slice)).toBeCloseTo(1000, 0);
  });

  it("devuelve vacío cuando el tramo es nulo o invertido", () => {
    expect(sliceBetween(straightLine, 1500, 500)).toEqual([]);
    expect(sliceBetween(straightLine, 500, 500)).toEqual([]);
  });

  it("devuelve vacío con menos de dos puntos", () => {
    expect(sliceBetween([{ latitude: 8.43, longitude: -82.44 }], 0, 100)).toEqual([]);
  });

  it("no se pasa del final del trazado", () => {
    const total = polylineLengthMeters(straightLine);
    const slice = sliceBetween(straightLine, 0, total + 5000);

    expect(polylineLengthMeters(slice)).toBeCloseTo(total, 0);
  });
});

describe("downsample", () => {
  it("nunca devuelve más puntos de los pedidos", () => {
    const result = downsample(straightLine, 25);
    expect(result.length).toBeLessThanOrEqual(25);
  });

  it("recorta un trazado largo al máximo admitido por el proveedor", () => {
    const long = Array.from({ length: 500 }, (_, i) => ({
      latitude: 8.43,
      longitude: -82.44 + i * 0.0002,
    }));

    const result = downsample(long, 25);

    expect(result.length).toBeLessThanOrEqual(25);
    expect(result.length).toBeGreaterThan(2);
  });

  it("preserva los extremos", () => {
    const result = downsample(straightLine, 5);

    expect(result[0]).toEqual(straightLine[0]);
    expect(result[result.length - 1]).toEqual(straightLine[straightLine.length - 1]);
  });

  it("devuelve el trazado intacto cuando ya cabe", () => {
    expect(downsample(straightLine, 50)).toEqual(straightLine);
  });

  it("reparte los puntos por distancia, no por índice", () => {
    // Trazado con muchos vértices apiñados al principio y una recta larga al final: un
    // submuestreo por índice dejaría toda la recta sin anclar y el proveedor se desviaría.
    const dense = Array.from({ length: 40 }, (_, i) => ({
      latitude: 8.43,
      longitude: -82.44 + i * 0.00002,
    }));
    const sparse = [
      { latitude: 8.43, longitude: -82.43 },
      { latitude: 8.43, longitude: -82.42 },
    ];
    const result = downsample([...dense, ...sparse], 6);

    const inSparseHalf = result.filter((point) => point.longitude > -82.435).length;
    expect(inSparseHalf).toBeGreaterThanOrEqual(2);
  });

  it("exige al menos dos puntos de salida", () => {
    expect(() => downsample(straightLine, 1)).toThrow();
  });
});

describe("haversineDistanceMeters", () => {
  it("mide cero entre un punto y sí mismo", () => {
    const point = { latitude: 8.43, longitude: -82.44 };
    expect(haversineDistanceMeters(point, point)).toBe(0);
  });

  it("aproxima 111 km por grado de latitud", () => {
    const distance = haversineDistanceMeters(
      { latitude: 8, longitude: -82 },
      { latitude: 9, longitude: -82 }
    );
    expect(distance).toBeGreaterThan(110000);
    expect(distance).toBeLessThan(112000);
  });
});
