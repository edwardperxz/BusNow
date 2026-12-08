import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, RefreshControl, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import RouteDetailScreen from './RouteDetailScreen';
import { useRoutesData } from '../features/routes/hooks/useRoutesData';
import RouteCard from '../features/routes/components/RouteCard';
import RoutesListState from '../features/routes/components/RoutesListState';
import RoutesListSkeleton from '../features/routes/components/RoutesListSkeleton';
import ScreenShell from '../components/layout/ScreenShell';

interface RoutesScreenProps {
  /** ID de ruta a abrir en detalle al montar (p. ej. desde Favoritos). */
  initialRouteId?: string | null;
  /** Se invoca cuando `initialRouteId` ya fue consumido, para que el padre lo limpie. */
  onInitialRouteConsumed?: () => void;
  /**
   * Volver a la pantalla anterior del navegador. Se usa cuando el detalle se abrió
   * desde fuera (p. ej. un favorito): "volver" regresa al origen, no a la lista de rutas.
   */
  onExternalBack?: () => void;
}

export default function RoutesScreen({
  initialRouteId,
  onInitialRouteConsumed,
  onExternalBack,
}: RoutesScreenProps = {}) {
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [showRouteDetail, setShowRouteDetail] = useState(false);
  const [openedExternally, setOpenedExternally] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { routes, loading, error, refetch } = useRoutesData();

  // Abrir automáticamente el detalle cuando llega una ruta objetivo (ej. un favorito).
  useEffect(() => {
    if (initialRouteId) {
      setSelectedRoute(initialRouteId);
      setShowRouteDetail(true);
      setOpenedExternally(true);
      onInitialRouteConsumed?.();
    }
  }, [initialRouteId, onInitialRouteConsumed]);

  const handleRoutePress = (routeId: string) => {
    setSelectedRoute(routeId);
    setShowRouteDetail(true);
    setOpenedExternally(false);
  };

  const handleBackFromDetail = () => {
    if (openedExternally && onExternalBack) {
      onExternalBack();
      return;
    }
    setShowRouteDetail(false);
    setSelectedRoute(null);
  };

  // Filtrar rutas por búsqueda
  const filteredRoutes = useMemo(() => {
    if (!searchQuery.trim()) return routes;
    const q = searchQuery.toLowerCase().trim();
    return routes.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.origin.toLowerCase().includes(q) ||
        r.destination.toLowerCase().includes(q) ||
        (r.code && r.code.toLowerCase().includes(q))
    );
  }, [routes, searchQuery]);

  // Índice de la ruta seleccionada en la lista filtrada (para color de acento)
  const selectedRouteIndex = useMemo(() => {
    if (!selectedRoute) return 0;
    return filteredRoutes.findIndex((r) => r.id === selectedRoute);
  }, [selectedRoute, filteredRoutes]);

  // Si se está mostrando el detalle, renderizar la pantalla correspondiente
  if (showRouteDetail) {
    return (
      <RouteDetailScreen
        routeId={selectedRoute ?? undefined}
        onBack={handleBackFromDetail}
        routeIndex={selectedRouteIndex >= 0 ? selectedRouteIndex : 0}
      />
    );
  }

  const hasSearch = searchQuery.trim().length > 0;
  const showEmpty = !loading && filteredRoutes.length === 0 && !error;

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void refetch()}
            tintColor={colors.primary}
          />
        }
      >
        {/* Título de la sección */}
        <Text style={[styles.title, { color: colors.gray900 }]}>
          {t('routes.screenTitle')}
        </Text>

        {/* Barra de búsqueda */}
        <View style={[styles.searchBar, { backgroundColor: colors.white, borderColor: colors.gray200 }]}>
          <Ionicons name="search-outline" size={20} color={colors.gray400} />
          <TextInput
            style={[styles.searchInput, { color: colors.gray800 }]}
            placeholder={t('routes.searchPlaceholder')}
            placeholderTextColor={colors.gray400}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            accessibilityLabel={t('routes.searchPlaceholder')}
          />
          {hasSearch ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.gray400} />
            </Pressable>
          ) : null}
        </View>

        {/* Contador de resultados */}
        {hasSearch && !loading && (
          <Text style={[styles.resultCount, { color: colors.gray500 }]}>
            {filteredRoutes.length === 1
              ? t('routes.oneResult')
              : t('routes.manyResults').replace('{count}', String(filteredRoutes.length))}
          </Text>
        )}

        {/* Estados: loading / empty / error */}
        {loading ? (
          <RoutesListSkeleton colors={colors} />
        ) : showEmpty ? (
          <View style={styles.emptyState}>
            <Ionicons name="bus-outline" size={48} color={colors.gray300} />
            <Text style={[styles.emptyTitle, { color: colors.gray600 }]}>
              {hasSearch ? t('routes.noSearchResults') : t('routes.noRoutes')}
            </Text>
            <Text style={[styles.emptyHint, { color: colors.gray400 }]}>
              {hasSearch ? t('routes.noSearchResultsHint') : t('routes.noRoutesHint')}
            </Text>
            {!hasSearch && (
              <Pressable
                onPress={() => void refetch()}
                style={[styles.retryButton, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: colors.white, fontWeight: '600' }}>{t('common.retry')}</Text>
              </Pressable>
            )}
          </View>
        ) : error && routes.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="cloud-offline-outline" size={48} color={colors.error} />
            <Text style={[styles.emptyTitle, { color: colors.gray600 }]}>
              {t('common.loadErrorTitle')}
            </Text>
            <Text style={[styles.emptyHint, { color: colors.gray500 }]}>
              {t('common.loadErrorHint')}
            </Text>
            <Pressable
              onPress={() => void refetch()}
              style={[styles.retryButton, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: colors.white, fontWeight: '600' }}>{t('common.retry')}</Text>
            </Pressable>
          </View>
        ) : (
          /* Lista de rutas */
          <View style={styles.listSection}>
            {filteredRoutes.map((route, index) => (
              <RouteCard
                key={route.id}
                route={route}
                index={index}
                colors={colors}
                onPress={handleRoutePress}
              />
            ))}
          </View>
        )}

        <View style={{ height: CommonStyles.spacing.xl }} />
      </ScrollView>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingTop: 80,
  },
  title: {
    ...CommonStyles.typography.h2,
    marginBottom: CommonStyles.spacing.md,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CommonStyles.spacing.sm,
    paddingHorizontal: CommonStyles.spacing.md,
    paddingVertical: CommonStyles.spacing.sm,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: CommonStyles.spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  resultCount: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: CommonStyles.spacing.sm,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: CommonStyles.spacing.sm,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 20,
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    marginTop: CommonStyles.spacing.xs,
  },
  listSection: {
    marginTop: CommonStyles.spacing.xs,
  },
});
