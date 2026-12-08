import React from 'react';
import {
  View,
  StyleSheet,
  Text,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getRouteColor, getTheme } from '../styles/colors';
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

  const accentColor = getRouteColor(routeIndex + 1);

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
    <View style={styles.messageState}>
      <Ionicons name={icon} size={48} color={colors.gray400} />
      <Text style={[styles.messageTitle, { color: colors.gray700 }]}>{title}</Text>
      {hint ? <Text style={[styles.messageHint, { color: colors.gray500 }]}>{hint}</Text> : null}
      <Pressable
        onPress={() => (notFound ? onBack?.() : void refetch())}
        style={[styles.messageButton, { backgroundColor: colors.primary }]}
      >
        <Text style={{ color: colors.white, fontWeight: '600' }}>
          {notFound ? t('routes.backToRoutes') : t('common.retry')}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      {/* Header compacto */}
      <View style={[styles.header, { backgroundColor: colors.white, borderBottomColor: colors.gray100 }]}>
        <View style={styles.headerTop}>
          <Pressable
            onPress={onBack}
            style={[styles.backBtn, { backgroundColor: colors.gray100 }]}
            accessibilityRole="button"
            accessibilityLabel={t('routes.backToRoutes')}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={18} color={colors.gray700} />
          </Pressable>

          <Text style={[styles.headerTitle, { color: colors.gray900 }]} numberOfLines={1}>
            {route?.name ?? t('routes.viewDetail')}
          </Text>

          {/* Botón de favorito en el header */}
          <Pressable
            onPress={handleToggleFavorite}
            disabled={favBusy}
            style={[styles.favBtn, { opacity: !canFavorite ? 0.4 : 1 }]}
            hitSlop={10}
            accessibilityLabel={favLabel}
          >
            <Ionicons
              name={isFav ? 'star' : 'star-outline'}
              size={20}
              color={isFav ? accentColor : colors.gray500}
            />
          </Pressable>
        </View>
      </View>

      {/* Contenido principal */}
      {loadingRoute && !route ? (
        <RouteDetailSkeleton colors={colors} />
      ) : notFound ? (
        renderMessageState('map-outline', t('routes.routeNotFound'), t('routes.routeNotFoundHint'))
      ) : error && !route ? (
        renderMessageState('cloud-offline-outline', t('common.loadErrorTitle'), t('common.loadErrorHint'))
      ) : route ? (
        <View style={{ flex: 1 }}>
          {/* Parte fija: siempre visible, no se desplaza con la lista de paradas. */}
          <RouteJourneyHeader
            colors={colors}
            origin={originLabel ?? ''}
            destination={destinationLabel ?? ''}
            stopCount={route.stops.length}
            accentColor={accentColor}
          />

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
          <View style={[styles.mapContainer, { backgroundColor: colors.white }]}>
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
                <MapFloatingPanel
                  elevation="elevated"
                  backgroundColor={colors.white}
                  padding={20}
                  maxWidth={280}
                  bordered={false}
                >
                  <View style={{ alignItems: 'center' }}>
                    <Ionicons name="lock-closed" size={28} color={colors.error} />
                    <Text style={[styles.mapLockTitle, { color: colors.gray800 }]}>
                      {t('auth.guestLockedTitle')}
                    </Text>
                    <Text style={[styles.mapLockBody, { color: colors.gray600 }]}>
                      {t('auth.guestLockedBody')}
                    </Text>
                  </View>
                </MapFloatingPanel>
              </View>
            )}
          </View>

          {/* Lista de paradas: única parte con scroll propio. */}
          <View style={[styles.stopsSection, { backgroundColor: colors.gray100 }]}>
            <RouteStopsList
              colors={colors}
              route={route}
              selectedStop={selectedStop}
              setSelectedStop={setSelectedStop}
              currentTime={currentTime}
              primaryBusId={activeBuses.primaryBus?.busId ?? null}
              highlightedStopId={highlightedStopId}
              header={
                <>
                  <RouteIncidentsCard colors={colors} routeId={route.id} />
                  <RouteSchedulesCard colors={colors} routeId={route.id} currentTime={currentTime} />
                  <Text style={[styles.stopsSectionTitle, { color: colors.gray500 }]}>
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
  header: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingVertical: CommonStyles.spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CommonStyles.spacing.sm,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  favBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveSection: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingTop: CommonStyles.spacing.md,
  },
  mapContainer: {
    height: 220,
    marginHorizontal: CommonStyles.spacing.md,
    marginTop: CommonStyles.spacing.sm,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  mapLockOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: Z_LAYERS.lockOverlays,
    backgroundColor: LOCK_OVERLAY_OPACITY,
  },
  mapLockTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  mapLockBody: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  stopsSection: {
    flex: 1,
    marginTop: CommonStyles.spacing.md,
    paddingTop: CommonStyles.spacing.sm,
  },
  stopsSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: CommonStyles.spacing.md,
    marginBottom: CommonStyles.spacing.sm,
  },
  messageState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: CommonStyles.spacing.lg,
    gap: CommonStyles.spacing.sm,
  },
  messageTitle: {
    ...CommonStyles.typography.h3,
    textAlign: 'center',
  },
  messageHint: {
    ...CommonStyles.typography.body,
    textAlign: 'center',
  },
  messageButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    marginTop: CommonStyles.spacing.xs,
  },
});

export default RouteDetailScreen;
