import assert from 'node:assert/strict';
import test from 'node:test';
import { MapTrace } from '../../../../styles/colors';
import { getBusSegmentColor } from '../segmentColors';

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('ningún trazado de bus es verde y todos admiten texto blanco', () => {
  for (const color of [...MapTrace.bus, MapTrace.originPin]) {
    const [r, g, b] = channels(color);
    assert.ok(g <= Math.max(r, b), `${color} es verdoso`);
    assert.ok(1.05 / (luminance(color) + 0.05) >= 4.5, `${color} no contrasta con blanco`);
  }
});

test('una ruta sin número usa la paleta del mapa según su posición en el viaje', () => {
  const route = { id: 'r', name: 'David - Boquete' };
  assert.equal(getBusSegmentColor(route, 0), MapTrace.bus[0]);
  assert.equal(getBusSegmentColor(route, 1), MapTrace.bus[1]);
});
