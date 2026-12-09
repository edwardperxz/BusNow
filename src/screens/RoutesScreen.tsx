import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, TextInput, Pressable, RefreshControl, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../styles/colors';
import { contentWidth, radius, spacing, TOUCH_TARGET, type } from '../styles/tokens';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { sidePaneWidth, useWideWeb } from '../hooks/useWideWeb';
import AppHeader from '../components/ui/AppHeader';
import EmptyState from '../components/ui/EmptyState';
import { useSettings } from '../context/SettingsContext';
import RouteDetailScreen from './RouteDetailScreen';
import { useRoutesData } from '../features/routes/hooks/useRoutesData';
import RouteCard from '../features/routes/components/RouteCard';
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
  onOpenMenu?: () => void;
}

export default function RoutesScreen({
  initialRouteId,
  onInitialRouteConsumed,
  onExternalBack,
  onOpenMenu,
}: RoutesScreenProps = {}) {
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [showRouteDetail, setShowRouteDetail] = useState(false);
  const [openedExternally, setOpenedExternally] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { routes, loading, error, refetch } = useRoutesData();
  const { width } = useWindowDimensions();
  const { horizontalPadding } = useResponsiveLayout();
  // Escritorio web: lista y detalle lado a lado, en vez de reemplazar una pantalla por otra.
  const isWideWeb = useWideWeb();
  const columns = !isWideWeb && width >= 720 ? 2 : 1;

  // Abrir automáticamente el detalle cuando llega una ruta objetivo (ej. un favorito).
  useEffect(() => {
    if (initialRouteId) {
      setSelectedRoute(initialRouteId);
      setShowRouteDetail(true);
      setOpenedExternally(true);
      onInitialRouteConsumed?.();
    }
  }, [initialRouteId, onInitialRouteConsumed]);

  const handleRoutePress = useCallback((routeId: string) => {
    setSelectedRoute(routeId);
    setShowRouteDetail(true);
    setOpenedExternally(false);
  }, []);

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
  if (showRouteDetail && !isWideWeb) {
    return (
      <RouteDetailScreen
        routeId={selectedRoute ?? undefined}
        onBack={handleBackFromDetail}
        routeIndex={selectedRouteIndex >= 0 ? selectedRouteIndex : 0}
      />
    );
  }

  const hasSearch = searchQuery.trim().length > 0;

  const emptyContent = loading && routes.length === 0 ? (
    <RoutesListSkeleton colors={colors} columns={columns} />
  ) : error && routes.length === 0 ? (
    <EmptyState
      icon="cloud-offline-outline"
      tone="error"
      title={t('common.loadErrorTitle')}
      description={t('common.loadErrorHint')}
      actionLabel={t('common.retry')}
      onAction={() => void refetch()}
    />
  ) : (
    <EmptyState
      icon="bus-outline"
      title={hasSearch ? t('routes.noSearchResults') : t('routes.noRoutes')}
      description={hasSearch ? t('routes.noSearchResultsHint') : t('routes.noRoutesHint')}
      actionLabel={hasSearch ? undefined : t('common.retry')}
      onAction={hasSearch ? undefined : () => void refetch()}
    />
  );

  const listView = (
    <ScreenShell backgroundColor={colors.background} edges={['bottom']}>
      <AppHeader
        title={t('routes.screenTitle')}
        onMenu={onOpenMenu}
        maxWidth={contentWidth.list}
      >
        <View style={[styles.searchBar, { backgroundColor: colors.surface }]}>
          <Ionicons name="search" size={20} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder={t('routes.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            accessibilityLabel={t('routes.searchPlaceholder')}
          />
          {hasSearch ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </AppHeader>

      <FlatList
        // `numColumns` no puede cambiar en caliente: la clave fuerza una lista nueva al girar.
        key={columns}
        numColumns={columns}
        data={loading && routes.length === 0 ? [] : filteredRoutes}
        keyExtractor={(route) => route.id}
        renderItem={({ item, index }) => (
          <View style={columns > 1 ? styles.cell : undefined}>
            <RouteCard
              route={item}
              index={index}
              colors={colors}
              onPress={handleRoutePress}
              selected={isWideWeb && showRouteDetail && item.id === selectedRoute}
            />
          </View>
        )}
        columnWrapperStyle={columns > 1 ? styles.columnGap : undefined}
        contentContainerStyle={[styles.list, { paddingHorizontal: horizontalPadding }]}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        ListHeaderComponent={
          hasSearch && !loading ? (
            <Text style={[type.overline, { color: colors.textMuted }]}>
              {filteredRoutes.length === 1
                ? t('routes.oneResult')
                : t('routes.manyResults').replace('{count}', String(filteredRoutes.length))}
            </Text>
          ) : null
        }
        ListEmptyComponent={emptyContent}
        refreshControl={
          <RefreshControl refreshing={loading && routes.length > 0} onRefresh={() => void refetch()} tintColor={colors.primaryText} />
        }
      />
    </ScreenShell>
  );

  if (!isWideWeb) {
    return listView;
  }

  return (
    <View style={[styles.wideRow, { backgroundColor: colors.background }]}>
      <View style={[styles.listPane, { width: sidePaneWidth(width), borderColor: colors.border }]}>{listView}</View>
      <View style={styles.detailPane}>
        {showRouteDetail && selectedRoute ? (
          <RouteDetailScreen
            key={selectedRoute}
            routeId={selectedRoute}
            onBack={openedExternally && onExternalBack ? handleBackFromDetail : undefined}
            routeIndex={selectedRouteIndex >= 0 ? selectedRouteIndex : 0}
            embedded
          />
        ) : (
          <EmptyState
            icon="git-branch-outline"
            title={t('routes.pickRouteTitle')}
            description={t('routes.pickRouteHint')}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    marginTop: 12,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: spacing.sm, minWidth: 0 },
  list: { width: '100%', maxWidth: contentWidth.list, alignSelf: 'center', paddingVertical: spacing.md, gap: 12 },
  columnGap: { gap: 12 },
  wideRow: { flex: 1, flexDirection: 'row' },
  listPane: { borderRightWidth: 1 },
  detailPane: { flex: 1, justifyContent: 'center' },
  // Mitad del ancho: así una última fila impar no se estira a todo lo ancho.
  cell: { width: '50%', flexShrink: 1 },
});
