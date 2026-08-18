import test from 'node:test';
import assert from 'node:assert/strict';

import { getTrafficLevel, getTrafficColor, TRAFFIC_COLORS } from '../traffic';

test('getTrafficLevel usa trafficFactor cuando está presente', () => {
  assert.equal(getTrafficLevel({ trafficFactor: 1.0 }), 'low');
  assert.equal(getTrafficLevel({ trafficFactor: 1.1 }), 'moderate');
  assert.equal(getTrafficLevel({ trafficFactor: 1.2 }), 'moderate');
  assert.equal(getTrafficLevel({ trafficFactor: 1.3 }), 'heavy');
  assert.equal(getTrafficLevel({ trafficFactor: 1.6 }), 'heavy');
});

test('getTrafficLevel cae al ratio de duraciones si no hay factor', () => {
  assert.equal(getTrafficLevel({ durationSeconds: 100, freeFlowDurationSeconds: 100 }), 'low');
  assert.equal(getTrafficLevel({ durationSeconds: 120, freeFlowDurationSeconds: 100 }), 'moderate');
  assert.equal(getTrafficLevel({ durationSeconds: 140, freeFlowDurationSeconds: 100 }), 'heavy');
});

test('getTrafficLevel devuelve null sin datos suficientes', () => {
  assert.equal(getTrafficLevel({}), null);
  assert.equal(getTrafficLevel({ durationSeconds: 100 }), null);
  assert.equal(getTrafficLevel({ freeFlowDurationSeconds: 0, durationSeconds: 100 }), null);
  assert.equal(getTrafficLevel({ trafficFactor: 0 }), null);
});

test('getTrafficColor usa color de Google o el fallback del tema', () => {
  assert.equal(getTrafficColor('low', '#000'), TRAFFIC_COLORS.low);
  assert.equal(getTrafficColor('heavy', '#000'), TRAFFIC_COLORS.heavy);
  assert.equal(getTrafficColor(null, '#123456'), '#123456');
});
