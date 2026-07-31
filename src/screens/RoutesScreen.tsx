import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import RouteDetailScreen from './RouteDetailScreen';
import { useRoutesData } from '../features/routes/hooks/useRoutesData';
import RoutesSummaryCard from '../features/routes/components/RoutesSummaryCard';
import RouteCard from '../features/routes/components/RouteCard';
import RoutesListState from '../features/routes/components/RoutesListState';
import RoutesListSkeleton from '../features/routes/components/RoutesListSkeleton';
import ScreenShell from '../components/layout/ScreenShell';
import { ENABLE_TEST_FEATURES } from '../demo/demoConfig';

export default function RoutesScreen() {
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [showRouteDetail, setShowRouteDetail] = useState(false);
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { routes, loading, error, refetch } = useRoutesData();

  const handleRoutePress = (routeId: string) => {
    setSelectedRoute(routeId);
    setShowRouteDetail(true);
  };

  const handleBackFromDetail = () => {
    setShowRouteDetail(false);
    setSelectedRoute(null);
  };

  // Si se está mostrando el detalle, renderizar la pantalla correspondiente
  if (showRouteDetail) {
    return (
      <RouteDetailScreen
        routeId={selectedRoute ?? undefined}
        onBack={handleBackFromDetail}
      />
    );
  }

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: CommonStyles.spacing.md }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refetch()} tintColor={colors.primary} />}
      >
        <RoutesSummaryCard colors={colors} routes={routes} />

        {/* Botón para ver mockup de alta fidelidad (solo habilitado explícitamente en producción) */}
        {ENABLE_TEST_FEATURES ? (
          <TouchableOpacity
            onPress={() => {
              setSelectedRoute(routes[0]?.id ?? null);
              setShowRouteDetail(true);
            }}
            style={{
              backgroundColor: colors.primary,
              padding: 14,
              borderRadius: 16,
              marginBottom: CommonStyles.spacing.lg,
              alignItems: 'center',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.08,
              shadowRadius: 8,
              elevation: 2,
            }}
          >
            <Text style={{
              color: colors.white === '#1F1F1F' ? '#FFFFFF' : colors.white,
              fontSize: 16,
              fontWeight: '600',
              marginBottom: 4
            }}>🗺️ {t('routes.viewRouteDetailMock')} (Mockup)</Text>
            <Text style={{
              color: (colors.white === '#1F1F1F' ? '#FFFFFF' : colors.white) + '80',
              fontSize: 12
            }}>{t('routes.highFidelityMockLabel')}</Text>
          </TouchableOpacity>
        ) : null}

        {/* Lista de rutas */}
        <View style={{ paddingBottom: CommonStyles.spacing.xl }}>
          <Text style={{
            ...CommonStyles.typography.h3,
            marginBottom: CommonStyles.spacing.md,
            color: colors.gray700
          }}>{t('routes.availableRoutes')}</Text>

          {loading ? (
            <RoutesListSkeleton colors={colors} />
          ) : (
            <RoutesListState
              colors={colors}
              loading={loading}
              isEmpty={!loading && routes.length === 0 && !error}
              error={error ? (error as Error).message : null}
              onRetry={() => void refetch()}
            />
          )}

          {routes.map((route, index) => (
            <RouteCard
              key={route.id}
              route={route}
              index={index}
              colors={colors}
              onPress={handleRoutePress}
            />
          ))}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
