import test from 'node:test';
import assert from 'node:assert/strict';

import { getMappableIncidents, getVisibleIncidents } from '../incidents';
import type { Incident } from '../../../../services/incidentService';

const now = Date.parse('2026-01-01T12:00:00Z');
const incident = (patch: Partial<Incident>): Incident => ({
  id: 'i',
  driverId: 'd',
  routeId: null,
  type: 'traffic',
  lat: 8.43,
  lng: -82.43,
  description: null,
  status: 'active',
  createdAt: '2026-01-01T11:00:00Z',
  expiresAt: '2026-01-01T13:00:00Z',
  ...patch,
});

test('oculta incidentes vencidos o resueltos', () => {
  const visible = getVisibleIncidents(
    [
      incident({ id: 'ok' }),
      incident({ id: 'old', expiresAt: '2026-01-01T11:59:00Z' }),
      incident({ id: 'done', status: 'resolved' }),
    ],
    now
  );
  assert.deepEqual(visible.map((item) => item.id), ['ok']);
});

test('no manda al mapa coordenadas inválidas', () => {
  const mappable = getMappableIncidents([
    incident({ id: 'ok' }),
    incident({ id: 'bad', lng: -8242429299521820 }),
    incident({ id: 'null', lat: null as unknown as number }),
  ]);
  assert.deepEqual(mappable.map((item) => item.id), ['ok']);
});
