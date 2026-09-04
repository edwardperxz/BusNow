import { showAlert } from '../services/appAlert';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  SectionList,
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
import { useAuth } from '../context/AuthContext';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { AppNavigation } from '../types/navigation';
import { getDeviceId } from '../utils/deviceId';
import {
  getRecentSearches,
  clearSearchHistory,
  deleteSearchLogEntry,
  SearchLogEntry,
} from '../services/supabaseTransport';

interface SearchHistoryScreenProps {
  navigation: AppNavigation;
}

interface HistorySection {
  title: string;
  data: SearchLogEntry[];
}

/** Orden estable de los grupos temporales (de más reciente a más antiguo). */
const GROUP_ORDER = [
  'searchHistory.groupedToday',
  'searchHistory.groupedYesterday',
  'searchHistory.groupedThisWeek',
  'searchHistory.groupedEarlier',
] as const;

function getGroupKey(isoDate: string): (typeof GROUP_ORDER)[number] {
  const now = new Date();
  const d = new Date(isoDate);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 86400000);
  const weekStart = new Date(todayStart.getTime() - 7 * 86400000);

  if (d >= todayStart) return 'searchHistory.groupedToday';
  if (d >= yesterdayStart) return 'searchHistory.groupedYesterday';
  if (d >= weekStart) return 'searchHistory.groupedThisWeek';
  return 'searchHistory.groupedEarlier';
}

function formatTime(isoDate: string, language: string): string {
  try {
    const d = new Date(isoDate);
    const locale = language === 'en' ? 'en-US' : 'es-PA';
    return d.toLocaleDateString(locale, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function SearchHistoryScreen({ navigation }: SearchHistoryScreenProps) {
  const { theme, t, language } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { profile, isAnonymous } = useAuth();
  const uid = !isAnonymous && profile ? profile.uid : null;
  const { horizontalPadding } = useResponsiveLayout();

  const [entries, setEntries] = useState<SearchLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const loadHistory = useCallback(async () => {
    setError(null);
    try {
      const deviceId = await getDeviceId();
      const results = await getRecentSearches(uid ?? null, deviceId);
      setEntries(results);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('No se pudo cargar el historial'));
    }
  }, [uid]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadHistory().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadHistory]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadHistory();
    setRefreshing(false);
  }, [loadHistory]);

  const handleClearHistory = useCallback(() => {
    showAlert(
      t('searchHistory.clear'),
      uid ? t('searchHistory.clearConfirmAccount') : t('searchHistory.clearConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            const previous = entries;
            setEntries([]);
            const deviceId = await getDeviceId();
            const ok = await clearSearchHistory(uid ?? null, deviceId);
            if (!ok) {
              // Revertir si el borrado remoto falló.
              setEntries(previous);
              showAlert(t('common.error'), t('searchHistory.clear'));
            }
          },
        },
      ],
    );
  }, [entries, t, uid]);

  const handleDeleteEntry = useCallback(
    (entry: SearchLogEntry) => {
      showAlert(
        t('searchHistory.deleteEntry'),
        t('searchHistory.deleteEntryConfirm'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.delete'),
            style: 'destructive',
            onPress: async () => {
              const previous = entries;
              setEntries((current) => current.filter((e) => e.id !== entry.id));
              const ok = await deleteSearchLogEntry(entry.id);
              if (!ok) {
                setEntries(previous);
                showAlert(t('common.error'), t('searchHistory.deleteEntry'));
              }
            },
          },
        ],
      );
    },
    [entries, t],
  );

  const handleEntryPress = useCallback(
    (entry: SearchLogEntry) => {
      if (entry.selectedRouteId) {
        navigation.navigate('routes', { routeId: entry.selectedRouteId });
      } else if (entry.destinationLat != null && entry.destinationLng != null) {
        navigation.navigate('map');
      } else {
        navigation.navigate('routes');
      }
    },
    [navigation],
  );

  // Construir secciones agrupadas por periodo, respetando el orden temporal.
  const sections: HistorySection[] = useMemo(() => {
    if (entries.length === 0) return [];

    const buckets = new Map<(typeof GROUP_ORDER)[number], SearchLogEntry[]>();
    for (const entry of entries) {
      const key = getGroupKey(entry.createdAt);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(entry);
    }

    return GROUP_ORDER.filter((key) => buckets.has(key)).map((key) => ({
      title: t(key),
      data: buckets.get(key)!,
    }));
  }, [entries, t]);

  const getEntryLabels = (entry: SearchLogEntry): { title: string; subtitle: string | null } => {
    if (entry.mode === 'routes_mode') {
      return { title: t('searchHistory.noDestination'), subtitle: null };
    }
    // destination_mode
    if (entry.routeName) {
      const subtitle =
        entry.routeOrigin && entry.routeDestination
          ? `${entry.routeOrigin} → ${entry.routeDestination}`
          : null;
      return { title: entry.routeName, subtitle };
    }
    if (entry.selectedRouteId) {
      return {
        title: t('searchHistory.routeName').replace('{name}', entry.selectedRouteId),
        subtitle: null,
      };
    }
    // Se buscó un destino pero ninguna ruta lo conectaba.
    return { title: t('searchHistory.destinationSearch'), subtitle: t('searchHistory.noRoute') };
  };

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="time-outline" size={64} color={colors.gray300} />
      <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>
        {t('searchHistory.emptyStateTitle')}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.gray400 }]}>
        {t('searchHistory.emptyStateSubtitle')}
      </Text>
      {!uid && (
        <>
          <Text style={[styles.emptyHint, { color: colors.gray400 }]}>
            {t('searchHistory.loginRequired')}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('auth')}
            style={[styles.loginButton, { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            <Text style={styles.loginButtonText}>{t('auth.loginButton')}</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  const renderEntry = ({ item }: { item: SearchLogEntry }) => {
    const isDestination = item.mode === 'destination_mode';
    const { title, subtitle } = getEntryLabels(item);

    return (
      <View style={[styles.card, { backgroundColor: colors.white }]}>
        <TouchableOpacity
          onPress={() => handleEntryPress(item)}
          style={styles.cardMain}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={title}
        >
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isDestination ? `${colors.accent}18` : `${colors.secondary}18` },
            ]}
          >
            <Ionicons
              name={isDestination ? 'location-outline' : 'bus-outline'}
              size={20}
              color={isDestination ? colors.accent : colors.secondary}
            />
          </View>

          <View style={styles.cardContent}>
            <Text style={[styles.entryLabel, { color: colors.gray800 }]} numberOfLines={1}>
              {title}
            </Text>
            {subtitle && (
              <Text style={[styles.entrySublabel, { color: colors.gray500 }]} numberOfLines={1}>
                {subtitle}
              </Text>
            )}
            <Text style={[styles.entryDate, { color: colors.gray400 }]}>
              {formatTime(item.createdAt, language)}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleDeleteEntry(item)}
          style={styles.deleteButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={t('searchHistory.deleteEntry')}
        >
          <Ionicons name="trash-outline" size={18} color={colors.gray400} />
        </TouchableOpacity>
      </View>
    );
  };

  const renderSectionHeader = ({ section }: { section: HistorySection }) => (
    <Text style={[styles.sectionHeader, { color: colors.gray400 }]}>{section.title}</Text>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.gray100 }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.white }]}>
        <Pressable
          onPress={() => (navigation.goBack ? navigation.goBack() : navigation.navigate('home'))}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Ionicons name="arrow-back" size={22} color={colors.primary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.gray800 }]} numberOfLines={1}>
          {t('searchHistory.title')}
        </Text>
        {entries.length > 0 && (
          <Pressable
            onPress={handleClearHistory}
            style={[styles.clearButton, { borderColor: colors.accent }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('searchHistory.clear')}
          >
            <Text style={[styles.clearButtonText, { color: colors.accent }]}>
              {t('searchHistory.clear')}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={[styles.emptyContainer, { paddingHorizontal: horizontalPadding }]}>
          <Ionicons name="warning-outline" size={48} color={colors.error} />
          <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>{t('common.error')}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              void loadHistory().finally(() => setLoading(false));
            }}
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          renderItem={renderEntry}
          renderSectionHeader={renderSectionHeader}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: horizontalPadding },
            entries.length === 0 && styles.listContentEmpty,
          ]}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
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
    gap: 8,
    ...CommonStyles.cardShadow,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    ...CommonStyles.typography.h2,
    flex: 1,
  },
  clearButton: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  clearButtonText: {
    fontSize: 12,
    fontWeight: '600',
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
  emptyHint: {
    ...CommonStyles.typography.body,
    textAlign: 'center',
    marginTop: 24,
    fontSize: 13,
  },
  loginButton: {
    marginTop: 12,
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
  listContentEmpty: {
    flexGrow: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    marginBottom: 10,
    ...CommonStyles.cardShadow,
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardContent: {
    flex: 1,
    gap: 2,
  },
  entryLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  entrySublabel: {
    fontSize: 12,
  },
  entryDate: {
    fontSize: 11,
    marginTop: 2,
  },
  deleteButton: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingTop: 12,
    paddingBottom: 6,
  },
});
