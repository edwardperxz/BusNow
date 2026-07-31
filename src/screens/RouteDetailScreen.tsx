import React from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Text,
  Pressable,
} from 'react-native';
import { CommonStyles } from '../styles/colors';
import RouteStopsMapView from '../features/map/components/RouteStopsMapView';
import { useRouteDetailData } from '../features/routes/hooks/useRouteDetailData';
import RouteDetailHeader from '../features/routes/components/RouteDetailHeader';
import RouteStopsList from '../features/routes/components/RouteStopsList';
import RouteDetailBottomBar from '../features/routes/components/RouteDetailBottomBar';
import RouteDetailSkeleton from '../features/routes/components/RouteDetailSkeleton';
import { RouteData } from '../features/routes/types';
import { useAppTheme } from '../hooks/useAppTheme';
import ScreenShell from '../components/layout/ScreenShell';
import { buildRouteMapShape } from '../features/map/utils/routeShape';

interface RouteDetailScreenProps {
  route?: RouteData;
  /** ID de ruta para cargar desde el backend. Si se provee, sobreescribe `route`. */
  routeId?: string;
  onBack?: () => void;
}

const RouteDetailScreen: React.FC<RouteDetailScreenProps> = ({
  route: routeProp,
  routeId,
  onBack,
}) => {
  const { route, loadingRoute, selectedStop, setSelectedStop, currentTime, error, refetch } = useRouteDetailData(
    routeId,
    routeProp
  );
  const { colors } = useAppTheme();
  const routeMapShape = React.useMemo(() => buildRouteMapShape(route), [route]);
  const originLabel = routeMapShape.origin?.address ?? route.startPoint;
  const destinationLabel = routeMapShape.destination?.address ?? route.endPoint;

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      <RouteDetailHeader colors={colors} title={route.name} onBack={onBack} />

      {loadingRoute ? (
        <RouteDetailSkeleton colors={colors} />
      ) : error ? (
        <View style={styles.errorState}>
          <Text style={{ color: '#B3261E', textAlign: 'center' }}>
            Error: {error instanceof Error ? error.message : String(error)}
          </Text>
          <Pressable
            onPress={() => void refetch()}
            style={{
              backgroundColor: colors.primary,
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 999,
              marginTop: 16,
            }}
          >
            <Text style={{ color: colors.white, fontWeight: '700' }}>Reintentar</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.mapContainer, { backgroundColor: colors.white }]}>
            <RouteStopsMapView
              stops={route.stops}
              routeCoordinates={routeMapShape.coordinates}
              originLabel={originLabel}
              destinationLabel={destinationLabel}
            />
          </View>

          <RouteStopsList
            colors={colors}
            route={route}
            selectedStop={selectedStop}
            setSelectedStop={setSelectedStop}
            currentTime={currentTime}
          />

          <RouteDetailBottomBar colors={colors} />
        </>
      )}
    </ScreenShell>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mapContainer: {
    height: 250,
    marginBottom: CommonStyles.spacing.sm,
  },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: CommonStyles.spacing.lg,
  },
});

export default RouteDetailScreen;