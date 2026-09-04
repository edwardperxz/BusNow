import { showAlert } from '../services/appAlert';
import React from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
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
    <View style={styles.emptyContainer}>
      <Ionicons name="star-outline" size={64} color={colors.gray300} />
      <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>
        {t('favorites.emptyStateTitle')}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.gray400 }]}>
        {t('favorites.emptyStateSubtitle')}
      </Text>
    </View>
  );

  const renderLoginRequired = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="lock-closed-outline" size={48} color={colors.gray300} />
      <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>
        {t('favorites.loginRequired')}
      </Text>
      <TouchableOpacity
        onPress={() => navigation.navigate('auth')}
        style={[styles.loginButton, { backgroundColor: colors.primary }]}
        activeOpacity={0.8}
      >
        <Text style={styles.loginButtonText}>
          {t('auth.loginButton')}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderError = () => (
    <View style={[styles.emptyContainer, { paddingHorizontal: horizontalPadding }]}>
      <Ionicons name="warning-outline" size={48} color={colors.error} />
      <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>
        {t('common.error')}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.gray400 }, { textAlign: 'center' }]}>
        {error?.message}
      </Text>
      <Pressable
        onPress={refetch}
        style={[styles.retryButton, { backgroundColor: colors.primary }]}
      >
        <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
      </Pressable>
    </View>
  );

  const renderItem = ({ item }: { item: FavoriteRoute }) => (
    <TouchableOpacity
      onPress={() => handleFavoritePress(item)}
      style={[styles.card, { backgroundColor: colors.white }]}
      activeOpacity={0.7}
    >
      <View style={[styles.iconContainer, { backgroundColor: `${colors.primary}12` }]}>
        <Ionicons name="bus" size={22} color={colors.primary} />
      </View>

      <View style={styles.cardContent}>
        <View style={styles.titleRow}>
          {item.routeCode ? (
            <View style={[styles.codeBadge, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={[styles.codeBadgeText, { color: colors.primary }]} numberOfLines={1}>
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

        <Text style={[styles.addedDate, { color: colors.gray400 }]}>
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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.gray100 }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.white }]}>
        <Pressable
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Ionicons name="arrow-back" size={22} color={colors.primary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.gray800 }]} numberOfLines={1}>
          {t('favorites.title')}
        </Text>
      </View>

      {/* Content */}
      {!canFavorite ? (
        renderLoginRequired()
      ) : loading && favorites.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error && favorites.length === 0 ? (
        renderError()
      ) : (
        <FlatList
          data={favorites}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: horizontalPadding },
            favorites.length === 0 && { flexGrow: 1 },
          ]}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={refetch}
              tintColor={colors.primary}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...CommonStyles.cardShadow,
  },
  backButton: {
    padding: 8,
    marginRight: 12,
  },
  headerTitle: {
    ...CommonStyles.typography.h2,
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    ...CommonStyles.typography.h3,
    textAlign: 'center',
    marginTop: 16,
  },
  emptySubtitle: {
    ...CommonStyles.typography.body,
    textAlign: 'center',
    marginTop: 8,
  },
  loginButton: {
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  listContent: {
    paddingTop: 16,
    paddingBottom: 24,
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
