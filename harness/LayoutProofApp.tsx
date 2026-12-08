/**
 * Banco de pruebas visual del reparto de overlays del mapa (solo web, solo desarrollo).
 *
 * Monta los componentes REALES que se superponían al poner un destino —columna de controles y
 * tarjeta de viaje (ETA + itinerario)— sobre la altura real del buscador, usando el mismo
 * `computeMapOverlayLayout` que usa `MapSection`. Después mide los rectángulos que ha pintado el
 * navegador y comprueba que no se cruzan: la comprobación se hace sobre el DOM renderizado, no
 * sobre la aritmética.
 *
 * Uso: `npm run layout:proof` (exporta la web con este entry y saca capturas con Chrome headless).
 * Parámetros por query string: `?sheet=hidden|neutral|expanded&eta=noBuses|live|none&top=59&bottom=34`.
 *
 * `top`/`bottom` simulan el safe area de iOS: `ScreenShell` monta un `SafeAreaView`, así que los
 * overlays no viven en la ventana entera sino en un contenedor más bajo. Repartir la ventana era
 * justo el fallo que este banco no veía (en web los insets son 0) y que en un iPhone pintaba la
 * tarjeta inferior encima de los avisos de arriba.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SettingsProvider } from '../src/context/SettingsContext';
import { getTheme } from '../src/styles/colors';
import MapControlsPanel from '../src/features/map/components/MapControlsPanel';
import TripSheetCard from '../src/features/map/components/TripSheetCard';
import { computeMapOverlayLayout } from '../src/features/map/utils/mapOverlayLayout';
import { getSearchSheetVisibleHeight } from '../src/components/searchSheetMetrics';
import type { SearchSheetPublicState } from '../src/components/searchSheetMetrics';
import { getEdgeMargin } from '../src/theme/mapOverlayStyles';
import { useResponsiveLayout } from '../src/hooks/useResponsiveLayout';
import type { TripLegView, TripSummaryView } from '../src/features/map/trip/tripLegLabels';

const LEGS: TripLegView[] = [
  {
    id: '0:originWalk',
    kind: 'walk',
    color: '#6B7280',
    order: 1,
    iconName: 'walk',
    title: 'Camina 6 min',
    subtitle: 'hasta Parada Central',
    durationText: '6 min',
    distanceText: '450 m',
    mapCalloutText: '6 min · 450 m',
    accessibilityLabel: 'Tramo 1: camina 6 min hasta Parada Central',
  },
  {
    id: '1:bus',
    kind: 'bus',
    color: '#0F9D58',
    order: 2,
    iconName: 'bus',
    title: 'Ruta 5 – David',
    subtitle: 'Parada Central → Av. Obaldía',
    durationText: '12 min',
    distanceText: '8 paradas',
    mapCalloutText: '12 min · 8 paradas',
    accessibilityLabel: 'Tramo 2: Ruta 5 desde Parada Central hasta Av. Obaldía',
  },
  {
    id: '2:finalWalk',
    kind: 'walk',
    color: '#6B7280',
    order: 3,
    iconName: 'walk',
    title: 'Camina 3 min',
    subtitle: 'hasta tu destino',
    durationText: '3 min',
    distanceText: '210 m',
    mapCalloutText: '3 min · 210 m',
    accessibilityLabel: 'Tramo 3: camina 3 min hasta tu destino',
  },
];

const SUMMARY: TripSummaryView = {
  durationText: '21 min',
  walkText: '660 m caminando',
  transferText: 'Sin trasbordos',
};

const SUMMARY_TEXT = [SUMMARY.durationText, SUMMARY.walkText, SUMMARY.transferText]
  .filter(Boolean)
  .join(' · ');

type EtaScenario = 'noBuses' | 'live' | 'none';

interface Params {
  sheet: SearchSheetPublicState;
  eta: EtaScenario;
  height: number | null;
  insetTop: number;
  insetBottom: number;
}

function readParams(): Params {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { sheet: 'neutral', eta: 'noBuses', height: null, insetTop: 0, insetBottom: 0 };
  }
  const params = new URLSearchParams(window.location.search);
  const sheet = params.get('sheet');
  const eta = params.get('eta');
  const height = Number(params.get('h'));
  const positive = (value: string | null) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  return {
    sheet: sheet === 'hidden' || sheet === 'expanded' ? sheet : 'neutral',
    eta: eta === 'live' || eta === 'none' ? eta : 'noBuses',
    // Alto de pantalla simulado. El navegador headless no da el viewport que se le pide, así que la
    // «pantalla» la dibuja el propio banco: así lo medido y lo fotografiado son el mismo rectángulo.
    height: Number.isFinite(height) && height > 0 ? height : null,
    insetTop: positive(params.get('top')),
    insetBottom: positive(params.get('bottom')),
  };
}

interface Rect {
  name: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Un nodo cuenta si el usuario lo ve: con fondo opaco y sin estar desvanecido. */
function isPainted(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.05) {
    return false;
  }
  const background = style.backgroundColor;
  if (!background || background === 'transparent') {
    return false;
  }
  // `rgba(255, 255, 255, 0.98)` → 0.98. Sin recortar el paréntesis final sale NaN y la tarjeta
  // entera se daba por invisible.
  const alphaMatch = /rgba?\([^)]*?,\s*([\d.]+)\s*\)$/.exec(background);
  const alpha = alphaMatch ? Number(alphaMatch[1]) : 1;
  return alpha > 0.05;
}

/**
 * Rectángulo VISIBLE de un nodo: su caja recortada por la de cada ancestro que corta lo que se sale
 * (`overflow` distinto de `visible`). Sin esto, una fila dentro del `ScrollView` de la tarjeta se
 * mide entera aunque el panel solo enseñe su mitad, y el banco denuncia solapes que en la captura
 * no existen.
 */
function visibleRect(element: HTMLElement): DOMRect | null {
  const box = element.getBoundingClientRect();
  let top = box.top;
  let bottom = box.bottom;
  let left = box.left;
  let right = box.right;
  let parent = element.parentElement;
  while (parent && parent !== document.body) {
    const overflow = window.getComputedStyle(parent);
    if (
      overflow.overflowX !== 'visible' ||
      overflow.overflowY !== 'visible'
    ) {
      const clip = parent.getBoundingClientRect();
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    parent = parent.parentElement;
  }
  if (bottom - top <= 0 || right - left <= 0) {
    return null;
  }
  return new DOMRect(left, top, right - left, bottom - top);
}

/**
 * Envolvente de lo que el overlay pinta realmente. Se unen solo los descendientes con fondo
 * visible: los contenedores transparentes que reservan hueco (el itinerario ocupa todo el alto que
 * el reparto le concede aunque la tarjeta sea más baja) darían solapes que el usuario no ve.
 */
function readRect(id: string, name: string): Rect | null {
  const wrapper = typeof document !== 'undefined' ? document.getElementById(id) : null;
  if (!wrapper) {
    return null;
  }
  let top = Infinity;
  let bottom = -Infinity;
  let left = Infinity;
  let right = -Infinity;
  wrapper.querySelectorAll('*').forEach((element) => {
    if (!isPainted(element as HTMLElement)) {
      return;
    }
    const box = visibleRect(element as HTMLElement);
    if (!box || box.width <= 0 || box.height <= 0) {
      return;
    }
    top = Math.min(top, box.top);
    bottom = Math.max(bottom, box.bottom);
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  });
  if (top === Infinity) {
    return null;
  }
  return { name, top, bottom, left, right };
}

function overlaps(a: Rect, b: Rect): boolean {
  const horizontal = a.left < b.right - 1 && b.left < a.right - 1;
  const vertical = a.top < b.bottom - 1 && b.top < a.bottom - 1;
  return horizontal && vertical;
}

function LayoutProofScreen() {
  const colors = getTheme(false);
  const { height: realHeight, isSmallPhone, isTablet, isDesktop, isLandscape } =
    useResponsiveLayout();
  const [{ sheet, eta, height, insetTop, insetBottom }] = useState(readParams);
  const windowHeight = height ?? realHeight;
  // Lo que `MapSection` mide con `onLayout` del contenedor del mapa: la ventana MENOS el safe area.
  const overlayAreaHeight = Math.max(0, windowHeight - insetTop - insetBottom);
  const [controlsHeight, setControlsHeight] = useState(0);
  const [verdict, setVerdict] = useState<string>('midiendo…');
  const settled = useRef(false);

  const edgeMargin = getEdgeMargin(isDesktop, isTablet, isSmallPhone);
  // Igual que `MapSection`: dentro del contenedor ya no se vuelve a sumar el inset superior.
  const safeTopOffset = edgeMargin + (isLandscape ? 8 : isDesktop ? 12 : 10);
  const device = { isDesktop, isTablet, isLandscape, isSmallPhone };

  const layout = computeMapOverlayLayout({
    windowHeight: overlayAreaHeight,
    safeTopOffset,
    controlsHeight,
    searchSheetState: sheet,
    device,
  });
  const sheetHeight = getSearchSheetVisibleHeight(sheet, device);

  // Se mide una vez que las alturas reales ya han llegado y las animaciones de entrada han
  // terminado: antes de eso los rectángulos aún no son los definitivos.
  useEffect(() => {
    if (settled.current) {
      return;
    }
    const timer = setTimeout(() => {
      settled.current = true;
      const rects = [
        readRect('proof-controls', 'controles'),
        readRect('proof-trip', 'viaje'),
        readRect('proof-sheet', 'buscador'),
      ].filter((rect): rect is Rect => rect !== null);

      const collisions: string[] = [];
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          if (overlaps(rects[i], rects[j])) {
            collisions.push(`${rects[i].name} ✕ ${rects[j].name}`);
          }
        }
      }
      const offscreen = rects.filter(
        (rect) => rect.bottom > windowHeight - insetBottom + 1 || rect.top < insetTop - 1
      );

      // Ancho: la tarjeta de viaje debe ocupar el ancho útil (en móvil, todo menos los márgenes).
      // Antes se encogía al ancho de su texto y quedaba una columna estrecha.
      const tripCard = rects.find((rect) => rect.name === 'viaje');
      const usableWidth = window.innerWidth - edgeMargin * 2;
      const cap = layout.tripCardNeedsCompactWidth
        ? isDesktop
          ? 380
          : isTablet
            ? 340
            : 300
        : isDesktop
          ? 440
          : isTablet
            ? 420
            : usableWidth;
      const expectedWidth = Math.min(usableWidth, cap);
      const narrow =
        tripCard && tripCard.right - tripCard.left < expectedWidth - 2
          ? `ESTRECHA tarjeta ${Math.round(tripCard.right - tripCard.left)}px < ${Math.round(expectedWidth)}px`
          : null;

      const detail = rects
        .map(
          (rect) =>
            `${rect.name} y:${Math.round(rect.top)}–${Math.round(rect.bottom)} x:${Math.round(
              rect.left
            )}–${Math.round(rect.right)}`
        )
        .join('  |  ');
      const measured = `medido controles=${Math.round(
        controlsHeight
      )} tarjetaMax=${layout.tripCardMaxHeight} · área ${overlayAreaHeight} (insets ${insetTop}/${insetBottom}) · ventana ${window.innerWidth}x${window.innerHeight} dpr=${
        window.devicePixelRatio
      }`;
      const problems = [
        ...collisions.map((pair) => `SOLAPE ${pair}`),
        ...offscreen.map((rect) => `FUERA DE PANTALLA ${rect.name}`),
        ...(narrow ? [narrow] : []),
      ];
      const text =
        problems.length === 0
          ? `OK sin solapes · sheet=${sheet} eta=${eta}\n${detail}\n${measured}`
          : `FALLO · ${problems.join(' / ')}\n${detail}\n${measured}`;
      setVerdict(text);
      if (typeof document !== 'undefined') {
        document.title = problems.length === 0 ? `OK ${sheet}/${eta}` : `FALLO ${sheet}/${eta}`;
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [
    controlsHeight,
    windowHeight,
    sheet,
    eta,
    layout.tripCardMaxHeight,
    layout.tripCardNeedsCompactWidth,
    insetTop,
    insetBottom,
    overlayAreaHeight,
    edgeMargin,
    isDesktop,
    isTablet,
  ]);

  return (
    <View style={[styles.root, { backgroundColor: '#DCE6DF', height: windowHeight }]}>
      {/* Sucedáneo del mapa: el trazado no interviene en el reparto vertical. */}
      <Text style={styles.mapLabel}>mapa</Text>

      {/* Contenedor equivalente al `SafeAreaView` de `ScreenShell`: los overlays viven aquí, no en
          la ventana entera. */}
      <View
        style={[styles.safeArea, { top: insetTop, bottom: insetBottom }]}
        pointerEvents="box-none"
      >
        <View nativeID="proof-controls" style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <MapControlsPanel
            colors={colors}
            topOffset={safeTopOffset}
            location={
              {
                coords: {
                  latitude: 8.43,
                  longitude: -82.43,
                  altitude: null,
                  accuracy: 10,
                  altitudeAccuracy: null,
                  heading: null,
                  speed: null,
                },
                timestamp: 0,
              } as never
            }
            onCenterUser={() => {}}
            demoMode={false}
            onHeightChange={setControlsHeight}
          />
        </View>

        <View nativeID="proof-trip" style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <TripSheetCard
            colors={colors}
            title="Hospital Chiriquí"
            subtitle="Ruta 5 – David"
            steps={[
              { text: 'Sube en Terminal de David', onPress: () => {} },
              { text: 'Bájate en Parque de Dolega', onPress: () => {} },
            ]}
            eta={{
              selectedBusId: eta === 'live' ? 'bus-1' : null,
              hasStopLocation: true,
              loading: false,
              error: null,
              eta:
                eta === 'live'
                  ? { durationText: '7 min', durationSeconds: 420, source: 'route' }
                  : null,
              lastUpdatedAt: null,
              isStale: false,
              boardingStopName: 'Parada Central',
              noBusesActive: eta === 'noBuses',
            }}
            summaryText={SUMMARY_TEXT}
            legs={LEGS}
            selectedLegId="1:bus"
            onSelectLeg={() => {}}
            expanded
            onToggleExpanded={() => {}}
            onClearTrip={() => {}}
            bottomOffset={layout.tripCardBottomOffset}
            maxHeight={layout.tripCardMaxHeight}
            compactWidth={layout.tripCardNeedsCompactWidth}
          />
        </View>

        {/* Buscador: se usa su altura visible real, la misma que consume el reparto. */}
        <View nativeID="proof-sheet" style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={[styles.sheet, { height: sheetHeight, backgroundColor: colors.white }]}>
            <Text style={styles.sheetText}>{`buscador (${sheet}) · ${sheetHeight}px`}</Text>
          </View>
        </View>
      </View>

      <View style={styles.verdict} pointerEvents="none">
        <Text style={styles.verdictText}>{verdict}</Text>
      </View>
    </View>
  );
}

export default function LayoutProofApp() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <LayoutProofScreen />
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    // Alto fijo: es la «pantalla» simulada, y nada puede desbordarla sin que se note. Se posiciona
    // en absoluto para que el contenedor flexible de Expo web no le imponga su propia altura.
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  safeArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  mapLabel: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    color: '#8AA394',
    fontSize: 40,
    fontWeight: '700',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,61,45,0.12)',
    alignItems: 'center',
    paddingTop: 12,
  },
  sheetText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  verdict: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15,23,42,0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    zIndex: 9999,
  },
  verdictText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
});
