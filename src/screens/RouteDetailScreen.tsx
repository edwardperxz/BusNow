import React from 'react';
import {
  View,
  StyleSheet,
  Text,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRouteColor } from '../styles/colors';
import { contentWidth, radius, spacing, type } from '../styles/tokens';
import AppHeader from '../components/ui/AppHeader';
import IconButton from '../components/ui/IconButton';
import EmptyState from '../components/ui/EmptyState';
import RouteStopsMapView from '../features/map/components/RouteStopsMapView';
import { useRouteDetailData } from '../features/routes/hooks/useRouteDetailData';
import { useRouteActiveBuses } from '../features/routes/hooks/useRouteActiveBuses';
import RouteStopsList from '../features/routes/components/RouteStopsList';
import RouteDetailLiveStatus from '../features/routes/components/RouteDetailLiveStatus';
import RouteDetailSkeleton from '../features/routes/components/RouteDetailSkeleton';
import RouteJourneyHeader from '../features/routes/components/RouteJourneyHeader';
import { RouteData } from '../features/routes/types';
import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { useGuestUsage } from '../hooks/useGuestUsage';
import { useFavorites } from '../features/routes/hooks/useFavorites';
import ScreenShell from '../components/layout/ScreenShell';
import { buildRouteMapShape } from '../features/map/utils/routeShape';
import { useHideNavChrome } from '../context/NavChromeContext';
import {
  Z_LAYERS,
  LOCK_OVERLAY_OPACITY,
} from '../theme/mapOverlayStyles';
import { MapFloatingPanel } from '../components/map/MapOverlay';
import { useState } from 'react';
import { showAlert } from '../services/appAlert';
import RouteSchedulesCard from '../features/routes/components/RouteSchedulesCard';
import RouteIncidentsCard from '../features/incidents/components/RouteIncidentsCard';

interface RouteDetailScreenProps {
  route?: RouteData;
  /** ID de ruta para cargar desde el backend. Si se provee, sobreescribe `route`. */
  routeId?: string;
  onBack?: () => void;
  /** Parada de abordaje resaltada (p. ej. proveniente del buscador del mapa). */
  highlightedStopId?: string | null;
  /** Índice de la ruta en la lista (para color de acento). */
  routeIndex?: number;
}

const RouteDetailScreen: React.FC<RouteDetailScreenProps> = ({
  route: routeProp,
  routeId,
  onBack,
  highlightedStopId = null,
  routeIndex = 0,
}) => {
  useHideNavChrome();

  const { route, loadingRoute, notFound, selectedStop, setSelectedStop, currentTime, error, refetch } =
    useRouteDetailData(routeId, routeProp);
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const guestUsage = useGuestUsage('eta');
  const { isFavorite, toggleFavorite, canFavorite } = useFavorites();
  const [favBusy, setFavBusy] = useState(false);

  const effectiveRouteId = routeId ?? routeProp?.id ?? route?.id;
  const activeBuses = useRouteActiveBuses(effectiveRouteId);

  const routeMapShape = React.useMemo(() => (route ? buildRouteMapShape(route) : null), [route]);
  const originLabel = routeMapShape?.origin?.address ?? route?.origin ?? route?.startPoint;
  const destinationLabel = routeMapShape?.destination?.address ?? route?.destination ?? route?.endPoint;

  const accentColor = getRouteColor(routeIndex + 1, colors);
  const { width, height } = useWindowDimensions();
  // Dos columnas en tablet, escritorio y móvil apaisado; en vertical, mapa arriba y paradas debajo.
  const split = width >= 760 || (width > height && width >= 560);
  const mapHeight = Math.round(Math.min(Math.max(height * 0.26, 150), 260));

  const handleToggleFavorite = async () => {
    // Un invitado veía una estrella apagada que no reaccionaba, con el motivo escondido en el
    // `accessibilityLabel`: la razón solo llegaba a quien usa lector de pantalla. Ahora el toque
    // sí responde y explica que basta con crear una cuenta.
    if (!canFavorite) {
      showAlert(t('routes.favoriteLoginRequiredTitle'), t('routes.favoriteLoginRequired'));
      return;
    }
    if (!route || favBusy) return;
    setFavBusy(true);
    try {
      await toggleFavorite(route.id, route.name, {
        routeCode: route.code,
        originLabel: route.origin,
        destinationLabel: route.destination,
      });
    } catch {
      // El contexto ya maneja el error internamente.
    } finally {
      setFavBusy(false);
    }
  };

  const isFav = canFavorite && route ? isFavorite(route.id) : false;
  const favLabel = !canFavorite
    ? t('routes.favoriteLoginRequired')
    : isFav
      ? t('routes.removeFavorite')
      : t('routes.addFavorite');

  const renderMessageState = (icon: keyof typeof Ionicons.glyphMap, title: string, hint?: string) => (
    <EmptyState
      icon={icon}
      title={title}
      description={hint}
      actionLabel={notFound ? t('routes.backToRoutes') : t('common.retry')}
      onAction={() => (notFound ? onBack?.() : void refetch())}
    />
  );

  const liveAndMap = route ? (
    <View style={split ? styles.mapColumn : undefined}>
      <View style={styles.liveSection}>
        <RouteDetailLiveStatus
          colors={colors}
          count={activeBuses.count}
          lastUpdatedAt={activeBuses.lastUpdatedAt}
          loading={activeBuses.loading}
          error={activeBuses.error}
          currentTime={currentTime}
        />
      </View>

      {/* Mapa de la ruta: fijo, siempre visible aunque se desplace la lista de paradas. */}
      <View
        style={[
          styles.mapContainer,
          split ? styles.mapFill : { height: mapHeight },
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <RouteStopsMapView
          stops={route.stops}
          routeCoordinates={routeMapShape?.coordinates}
          encodedPolyline={route.geometryPolyline}
          originLabel={originLabel}
          destinationLabel={destinationLabel}
          selectedStopId={selectedStop}
          onStopPress={(stopId) => setSelectedStop(stopId === selectedStop ? null : stopId)}
        />

        {/* Overlay de bloqueo para invitados agotados */}
        {guestUsage.exhausted && (
          <View style={styles.mapLockOverlay}>
            <MapFloatingPanel elevation="elevated" backgroundColor={colors.surface} padding={20} maxWidth={280} bordered={false}>
              <View style={styles.mapLockContent}>
                <Ionicons name="lock-closed" size={28} color={colors.error} />
                <Text style={[type.bodyStrong, styles.centered, { color: colors.text }]}>
                  {t('auth.guestLockedTitle')}
                </Text>
                <Text style={[type.caption, styles.centered, { color: colors.textMuted }]}>
                  {t('auth.guestLockedBody')}
                </Text>
              </View>
            </MapFloatingPanel>
          </View>
        )}
      </View>
    </View>
  ) : null;

  return (
    <ScreenShell backgroundColor={colors.background} edges={['bottom']}>
      <AppHeader
        title={route?.name ?? t('routes.viewDetail')}
        onBack={onBack}
        backLabel={t('routes.backToRoutes')}
        maxWidth={contentWidth.list}
        right={
          <IconButton
            icon={isFav ? 'star' : 'star-outline'}
            label={favLabel}
            onPress={() => void handleToggleFavorite()}
            color={isFav ? colors.accent : colors.onHeader}
            backgroundColor={colors.headerControl}
          />
        }
      >
        {route ? (
          <RouteJourneyHeader
            colors={colors}
            origin={originLabel ?? ''}
            destination={destinationLabel ?? ''}
            stopCount={route.stops.length}
          />
        ) : null}
      </AppHeader>

      {loadingRoute && !route ? (
        <RouteDetailSkeleton colors={colors} />
      ) : notFound ? (
        renderMessageState('map-outline', t('routes.routeNotFound'), t('routes.routeNotFoundHint'))
      ) : error && !route ? (
        renderMessageState('cloud-offline-outline', t('common.loadErrorTitle'), t('common.loadErrorHint'))
      ) : route ? (
        <View style={[styles.body, split && styles.bodySplit]}>
          {liveAndMap}

          {/* Lista de paradas: única parte con scroll propio. */}
          <View style={styles.stopsSection}>
            <RouteStopsList
              colors={colors}
              route={route}
              accentColor={accentColor}
              selectedStop={selectedStop}
              setSelectedStop={setSelectedStop}
              currentTime={currentTime}
              primaryBusId={activeBuses.primaryBus?.busId ?? null}
              highlightedStopId={highlightedStopId}
              header={
                <>
                  <RouteIncidentsCard colors={colors} routeId={route.id} />
                  <RouteSchedulesCard colors={colors} routeId={route.id} currentTime={currentTime} />
                  <Text style={[type.overline, styles.stopsSectionTitle, { color: colors.textMuted }]}>
                    {t('routes.stopsSectionTitle')}
                  </Text>
                </>
              }
            />
          </View>
        </View>
      ) : null}
    </ScreenShell>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1, width: '100%', maxWidth: contentWidth.list, alignSelf: 'center' },
  bodySplit: { flexDirection: 'row' },
  mapColumn: { flex: 1.1, paddingBottom: spacing.md },
  liveSection: { paddingHorizontal: spacing.md, paddingTop: 12 },
  mapContainer: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  mapFill: { flex: 1 },
  mapLockOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: Z_LAYERS.lockOverlays,
    backgroundColor: LOCK_OVERLAY_OPACITY,
  },
  mapLockContent: { alignItems: 'center', gap: spacing.sm },
  centered: { textAlign: 'center' },
  stopsSection: { flex: 1, paddingTop: 12 },
  stopsSectionTitle: { paddingTop: spacing.sm, paddingBottom: spacing.sm },
});

export default RouteDetailScreen;
