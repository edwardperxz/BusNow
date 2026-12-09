import { showAlert } from '../services/appAlert';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  SectionList,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import AppHeader, { useAppHeaderTone } from '../components/ui/AppHeader';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonList } from '../components/ui/Skeletons';
import IconButton from '../components/ui/IconButton';
import { contentWidth } from '../styles/tokens';
import { useAuth } from '../context/AuthContext';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { AppNavigation } from '../types/navigation';
import {
  getSearchHistory,
  clearLocalSearchHistory,
  removeSearchHistoryEntry,
  SearchLogEntry,
} from '../services/searchHistoryStore';
import { translate } from '../services/i18n';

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
  const headerTone = useAppHeaderTone();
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
      setEntries(await getSearchHistory(uid));
    } catch (e) {
      setError(e instanceof Error ? e : new Error(translate('system.historyLoadFailed')));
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
            try {
              await clearLocalSearchHistory(uid);
            } catch {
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
              try {
                await removeSearchHistoryEntry(uid, entry.id);
              } catch {
                setEntries(previous);
                showAlert(t('common.error'), t('searchHistory.deleteEntry'));
              }
            },
          },
        ],
      );
    },
    [entries, t, uid],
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
    if (entry.destinationLabel) {
      return {
        title: t('searchHistory.toDestination').replace('{dest}', entry.destinationLabel),
        subtitle: entry.routeName ?? (entry.selectedRouteId ? null : t('searchHistory.noRoute')),
      };
    }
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
    <EmptyState
      icon="time-outline"
      title={t('searchHistory.emptyStateTitle')}
      description={`${t('searchHistory.emptyStateSubtitle')}\n\n${t('searchHistory.localOnly')}`}
    />
  );

  const renderEntry = ({ item }: { item: SearchLogEntry }) => {
    const isDestination = item.mode === 'destination_mode';
    const { title, subtitle } = getEntryLabels(item);

    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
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
              { backgroundColor: isDestination ? colors.accentSoft : colors.primarySoft },
            ]}
          >
            <Ionicons
              name={isDestination ? 'location-outline' : 'bus-outline'}
              size={20}
              color={isDestination ? colors.accentText : colors.primaryText}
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
            <Text style={[styles.entryDate, { color: colors.textMuted }]}>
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
    <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>{section.title}</Text>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['bottom']}>
      <AppHeader
        title={t('searchHistory.title')}
        onBack={headerTone.light ? undefined : () => (navigation.goBack ? navigation.goBack() : navigation.navigate('home'))}
        right={
          entries.length > 0 ? (
            <IconButton
              icon="trash-outline"
              label={t('searchHistory.clear')}
              onPress={handleClearHistory}
              color={headerTone.onControl}
              backgroundColor={headerTone.control}
            />
          ) : null
        }
      />

      {/* Content */}
      {loading ? (
        <SkeletonList style={[styles.listContent, { paddingHorizontal: horizontalPadding }]} />
      ) : error ? (
        <EmptyState
          icon="warning-outline"
          tone="error"
          title={t('common.error')}
          actionLabel={t('common.retry')}
          onAction={() => {
            setLoading(true);
            void loadHistory().finally(() => setLoading(false));
          }}
        />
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
              tintColor={colors.primaryText}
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
