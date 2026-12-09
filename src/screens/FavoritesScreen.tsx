import { showAlert } from '../services/appAlert';
import React from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Pressable,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import { useWideWeb } from '../hooks/useWideWeb';
import AppHeader from '../components/ui/AppHeader';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonList } from '../components/ui/Skeletons';
import { contentWidth } from '../styles/tokens';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useFavorites, FavoriteRoute } from '../features/routes/hooks/useFavorites';
import { AppNavigation } from '../types/navigation';

interface FavoritesScreenProps {
  navigation: AppNavigation;
}

export default function FavoritesScreen({ navigation }: FavoritesScreenProps) {
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { favorites, loading, error, refetch, removeFavorite, canFavorite } = useFavorites();
  const { horizontalPadding } = useResponsiveLayout();
  const wideWeb = useWideWeb();

  const handleBack = () => (navigation.goBack ? navigation.goBack() : navigation.navigate('home'));

  const handleRemoveFavorite = (item: FavoriteRoute) => {
    showAlert(
      t('favorites.removeConfirmTitle'),
      `${t('favorites.removeConfirmMessage').replace('{name}', item.routeName)}`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFavorite(item.id);
            } catch {
              // Error already handled by the hook
            }
          },
        },
      ],
    );
  };

  const handleFavoritePress = (item: FavoriteRoute) => {
    navigation.navigate('routes', { routeId: item.routeId });
  };

  const renderEmpty = () => (
    <EmptyState icon="star-outline" title={t('favorites.emptyStateTitle')} description={t('favorites.emptyStateSubtitle')} />
  );

  const renderLoginRequired = () => (
    <EmptyState
      icon="lock-closed-outline"
      title={t('favorites.loginRequired')}
      actionLabel={t('auth.loginButton')}
      onAction={() => navigation.navigate('auth')}
    />
  );

  const renderError = () => (
    <EmptyState
      icon="warning-outline"
      tone="error"
      title={t('common.error')}
      description={error?.message}
      actionLabel={t('common.retry')}
      onAction={() => void refetch()}
    />
  );

  const renderItem = ({ item }: { item: FavoriteRoute }) => (
    <TouchableOpacity
      onPress={() => handleFavoritePress(item)}
      style={[styles.card, wideWeb && styles.cardGrid, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
      activeOpacity={0.7}
    >
      <View style={[styles.iconContainer, { backgroundColor: `${colors.primary}12` }]}>
        <Ionicons name="bus" size={22} color={colors.primaryText} />
      </View>

      <View style={styles.cardContent}>
        <View style={styles.titleRow}>
          {item.routeCode ? (
            <View style={[styles.codeBadge, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={[styles.codeBadgeText, { color: colors.primaryText }]} numberOfLines={1}>
                {item.routeCode}
              </Text>
            </View>
          ) : null}
          <Text
            style={[styles.routeName, { color: colors.gray800 }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {item.routeName}
          </Text>
        </View>

        {item.originLabel || item.destinationLabel ? (
          <View style={styles.stopRow}>
            <Ionicons name="git-branch-outline" size={14} color={colors.gray400} style={{ marginRight: 4 }} />
            <Text
              style={[styles.stopName, { color: colors.gray500 }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {[item.originLabel, item.destinationLabel].filter(Boolean).join(' → ')}
            </Text>
          </View>
        ) : item.boardingStopName ? (
          <View style={styles.stopRow}>
            <Ionicons name="location" size={14} color={colors.gray400} style={{ marginRight: 4 }} />
            <Text
              style={[styles.stopName, { color: colors.gray500 }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {item.boardingStopName}
            </Text>
          </View>
        ) : null}

        <Text style={[styles.addedDate, { color: colors.textMuted }]}>
          {t('favorites.addedDate').replace(
            '{date}',
            new Date(item.addedAt).toLocaleDateString('es-PA', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }),
          )}
        </Text>
      </View>

      <Pressable
        onPress={() => handleRemoveFavorite(item)}
        style={styles.deleteButton}
        accessibilityLabel={t('favorites.remove')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        {({ pressed }) => (
          <Ionicons
            name="trash-outline"
            size={20}
            color={colors.error}
            style={{ opacity: pressed ? 0.5 : 1 }}
          />
        )}
      </Pressable>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['bottom']}>
      <AppHeader
        title={t('favorites.title')}
        onBack={wideWeb ? undefined : handleBack}
        maxWidth={wideWeb ? contentWidth.list : undefined}
      />

      {/* Content */}
      {!canFavorite ? (
        renderLoginRequired()
      ) : loading && favorites.length === 0 ? (
        <SkeletonList style={[styles.listContent, wideWeb && styles.listContentWide, { paddingHorizontal: horizontalPadding }]} />
      ) : error && favorites.length === 0 ? (
        renderError()
      ) : (
        <FlatList
          // En la web ancha los favoritos van en dos columnas; FlatList exige remontar al cambiar.
          key={wideWeb ? 'grid' : 'list'}
          numColumns={wideWeb ? 2 : 1}
          columnWrapperStyle={wideWeb ? styles.gridRow : undefined}
          data={favorites}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            wideWeb && styles.listContentWide,
            { paddingHorizontal: horizontalPadding },
            favorites.length === 0 && { flexGrow: 1 },
          ]}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={refetch}
              tintColor={colors.primaryText}
              colors={[colors.primary]}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    width: '100%',
    maxWidth: contentWidth.reading,
    alignSelf: 'center',
    paddingTop: 16,
    paddingBottom: 24,
  },
  listContentWide: {
    maxWidth: contentWidth.list,
  },
  gridRow: {
    gap: 12,
  },
  cardGrid: {
    flex: 1,
    // Solo se usa en la web ancha: con un número impar de favoritos, el último no ocupa toda la fila.
    maxWidth: 'calc(50% - 6px)' as unknown as number,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    ...CommonStyles.cardShadow,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardContent: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 64,
  },
  codeBadgeText: {
    ...CommonStyles.typography.small,
    fontWeight: '700',
  },
  routeName: {
    ...CommonStyles.typography.bodyMedium,
    fontWeight: '600',
    flexShrink: 1,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopName: {
    ...CommonStyles.typography.small,
  },
  addedDate: {
    ...CommonStyles.typography.small,
    marginTop: 2,
  },
  deleteButton: {
    padding: 10,
  },
});
