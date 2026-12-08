/**
 * El bug que motiva estos tests: al poner un destino, la tarjeta de ETA, el itinerario y el bottom
 * sheet del buscador se pintaban unos encima de otros. La cura de fondo fue fundir el ETA y el
 * itinerario en UNA tarjeta inferior, así que ahora solo hay tres bandas verticales (controles →
 * tarjeta de viaje → buscador) y aquí se comprueba que son disjuntas para cada combinación de
 * dispositivo y estado del buscador.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeMapOverlayLayout,
  TRIP_CARD_MIN_TIMELINE_HEIGHT,
  TRIP_CARD_COLLAPSED_HEIGHT,
  type MapOverlayLayoutInput,
} from '../mapOverlayLayout';
import {
  getSearchSheetVisibleHeight,
  type SearchSheetLayoutInput,
  type SearchSheetPublicState,
} from '../../../../components/searchSheetMetrics';
import { ELEMENT_GAP } from '../../../../theme/overlayMetrics';

interface Device extends SearchSheetLayoutInput {
  name: string;
  windowHeight: number;
  safeTopOffset: number;
}

const DEVICES: Device[] = [
  {
    name: 'móvil pequeño',
    windowHeight: 667,
    safeTopOffset: 26,
    isDesktop: false,
    isTablet: false,
    isLandscape: false,
    isSmallPhone: true,
  },
  {
    // El del pantallazo del usuario: iPhone 14/15 en vertical.
    name: 'móvil estándar',
    windowHeight: 852,
    safeTopOffset: 59,
    isDesktop: false,
    isTablet: false,
    isLandscape: false,
    isSmallPhone: false,
  },
  {
    name: 'móvil apaisado',
    windowHeight: 393,
    safeTopOffset: 20,
    isDesktop: false,
    isTablet: false,
    isLandscape: true,
    isSmallPhone: false,
  },
  {
    name: 'tablet',
    windowHeight: 1180,
    safeTopOffset: 40,
    isDesktop: false,
    isTablet: true,
    isLandscape: false,
    isSmallPhone: false,
  },
  {
    name: 'escritorio',
    windowHeight: 900,
    safeTopOffset: 32,
    isDesktop: true,
    isTablet: false,
    isLandscape: false,
    isSmallPhone: false,
  },
];

const SHEET_STATES: SearchSheetPublicState[] = ['hidden', 'neutral', 'expanded'];
const CONTROLS_HEIGHTS = [0, 56, 118, 170];

function inputsFor(device: Device): MapOverlayLayoutInput[] {
  const inputs: MapOverlayLayoutInput[] = [];
  for (const searchSheetState of SHEET_STATES) {
    for (const controlsHeight of CONTROLS_HEIGHTS) {
      inputs.push({
        windowHeight: device.windowHeight,
        safeTopOffset: device.safeTopOffset,
        controlsHeight,
        searchSheetState,
        device,
      });
    }
  }
  return inputs;
}

function describe(input: MapOverlayLayoutInput): string {
  return `sheet=${input.searchSheetState} controles=${input.controlsHeight}`;
}

for (const device of DEVICES) {
  test(`[${device.name}] la tarjeta de viaje no invade la columna de controles`, () => {
    for (const input of inputsFor(device)) {
      const layout = computeMapOverlayLayout(input);
      if (layout.tripCardMaxHeight === 0) {
        continue; // Sin hueco no se pinta: no puede solaparse.
      }
      const cardTop = input.windowHeight - layout.tripCardBottomOffset - layout.tripCardMaxHeight;
      assert.ok(
        cardTop >= layout.controlsBottom + ELEMENT_GAP - 1,
        `${describe(input)}: la tarjeta arranca en ${cardTop} y los controles acaban en ${layout.controlsBottom}`
      );
    }
  });

  test(`[${device.name}] la tarjeta de viaje se apoya sobre el buscador, suba o baje`, () => {
    for (const input of inputsFor(device)) {
      const layout = computeMapOverlayLayout(input);
      const sheetVisible = getSearchSheetVisibleHeight(input.searchSheetState, device);
      assert.ok(
        layout.tripCardBottomOffset >= sheetVisible + ELEMENT_GAP,
        `${describe(input)}: tarjeta a ${layout.tripCardBottomOffset} del borde, buscador ocupa ${sheetVisible}`
      );
      const cardBottom = input.windowHeight - layout.tripCardBottomOffset;
      assert.ok(
        cardBottom <= input.windowHeight - sheetVisible,
        `${describe(input)}: la tarjeta entra en el buscador`
      );
    }
  });

  test(`[${device.name}] la tarjeta cabe en pantalla y no pasa de media`, () => {
    for (const input of inputsFor(device)) {
      const layout = computeMapOverlayLayout(input);
      assert.ok(layout.tripCardMaxHeight >= 0, `${describe(input)}: alto negativo`);
      assert.ok(
        layout.tripCardMaxHeight <= Math.round(input.windowHeight * 0.5),
        `${describe(input)}: la tarjeta se come más de media pantalla`
      );
    }
  });

  test(`[${device.name}] si no cabe ni colapsada, se estrecha en vez de tapar los controles`, () => {
    for (const input of inputsFor(device)) {
      const layout = computeMapOverlayLayout(input);
      // La tarjeta nunca mide menos que su alto colapsado, así que cuando el reparto le da menos
      // sube hasta la banda de la columna de controles: ahí debe pedir el ancho reducido para
      // convivir con ella (la columna vive pegada al borde derecho).
      assert.equal(
        layout.tripCardNeedsCompactWidth,
        layout.tripCardMaxHeight < TRIP_CARD_COLLAPSED_HEIGHT,
        `${describe(input)}: hueco ${layout.tripCardMaxHeight}px y ancho compacto=${layout.tripCardNeedsCompactWidth}`
      );
    }
  });
}

test('el buscador desplegado retira la tarjeta del mapa', () => {
  for (const device of DEVICES) {
    for (const input of inputsFor(device)) {
      const layout = computeMapOverlayLayout(input);
      assert.equal(layout.searchSheetCoversMap, input.searchSheetState === 'expanded');
    }
  }
});

test('iPhone: el reparto usa el alto del área de mapa, no el de la ventana', () => {
  // El fallo real: en iOS `ScreenShell` monta un `SafeAreaView`, así que los overlays viven en un
  // contenedor 93 px más bajo que la ventana (notch 59 + barra de gestos 34). Repartiendo la
  // ventana entera, la tarjeta —anclada abajo— se creía con más hueco del que hay y su cabecera
  // subía hasta la columna de controles. `MapSection` mide el contenedor y pasa ESE alto.
  const insetTop = 59;
  const insetBottom = 34;
  const windowHeight = 852;
  const mapAreaHeight = windowHeight - insetTop - insetBottom;
  const base = {
    // Dentro del contenedor el notch ya está descontado: solo queda el margen de borde.
    safeTopOffset: 26,
    controlsHeight: 170,
    searchSheetState: 'neutral' as SearchSheetPublicState,
    device: {
      isDesktop: false,
      isTablet: false,
      isLandscape: false,
      isSmallPhone: false,
    },
  };

  const correcto = computeMapOverlayLayout({ ...base, windowHeight: mapAreaHeight });
  const cardTop = mapAreaHeight - correcto.tripCardBottomOffset - correcto.tripCardMaxHeight;
  assert.ok(
    cardTop >= correcto.controlsBottom + ELEMENT_GAP - 1,
    `tarjeta en ${cardTop} contra controles que acaban en ${correcto.controlsBottom}`
  );

  // Y así se veía el fallo: repartiendo la ventana (y sumando otra vez el notch al offset superior,
  // como hacía la pantalla) el hueco calculado es mayor que el real, pero la tarjeta se sigue
  // apoyando en el borde del contenedor.
  const conVentana = computeMapOverlayLayout({
    ...base,
    windowHeight,
    safeTopOffset: base.safeTopOffset + insetTop,
  });
  const cardTopRoto = mapAreaHeight - conVentana.tripCardBottomOffset - conVentana.tripCardMaxHeight;
  assert.ok(
    cardTopRoto < conVentana.controlsBottom,
    'el escenario roto debe reproducir el solape que motivó el arreglo'
  );
});

test('fundir el ETA en la tarjeta devuelve el sitio que se comía la segunda tarjeta', () => {
  // Escenario del pantallazo, ya con el área de mapa real de un iPhone 14: controles medidos,
  // buscador en reposo. Con el ETA como tarjeta flotante aparte (~190 px + su separación) al
  // itinerario no le quedaba ni para una fila de la línea de tiempo y salía siempre colapsado.
  const mapAreaHeight = 852 - 59 - 34;
  const layout = computeMapOverlayLayout({
    windowHeight: mapAreaHeight,
    safeTopOffset: 26,
    controlsHeight: 170,
    searchSheetState: 'neutral',
    device: { isDesktop: false, isTablet: false, isLandscape: false, isSmallPhone: false },
  });

  assert.equal(layout.searchSheetVisibleHeight, 270);
  assert.equal(layout.tripCardBottomOffset, 270 + ELEMENT_GAP);
  assert.equal(layout.tripCardNeedsCompactWidth, false);

  const ETA_CARD_HEIGHT = 190;
  const huecoAntes = layout.tripCardMaxHeight - (ETA_CARD_HEIGHT + ELEMENT_GAP);
  assert.ok(
    huecoAntes < TRIP_CARD_COLLAPSED_HEIGHT + TRIP_CARD_MIN_TIMELINE_HEIGHT,
    'el escenario de partida debe ser uno en el que las dos tarjetas no cabían desplegadas'
  );
  assert.ok(
    layout.tripCardMaxHeight >= TRIP_CARD_COLLAPSED_HEIGHT + TRIP_CARD_MIN_TIMELINE_HEIGHT,
    `con una sola tarjeta debe caber la línea de tiempo (${layout.tripCardMaxHeight}px)`
  );
});

test('sin buscador la tarjeta baja hasta el borde y no se considera tapada', () => {
  const layout = computeMapOverlayLayout({
    windowHeight: 844,
    safeTopOffset: 20,
    controlsHeight: 100,
    searchSheetState: 'expanded',
    searchSheetAbsent: true,
    device: { isDesktop: false, isTablet: false, isLandscape: false, isSmallPhone: false },
  });
  assert.equal(layout.searchSheetVisibleHeight, 0);
  assert.equal(layout.searchSheetCoversMap, false);
  assert.ok(layout.tripCardBottomOffset < 20);
});
