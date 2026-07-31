import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { getTheme } from '../../../styles/colors';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { useSettings } from '../../../context/SettingsContext';

interface HomeSkeletonProps {
  colors: ReturnType<typeof getTheme>;
}

export default function HomeSkeleton({ colors }: HomeSkeletonProps) {
  const { t } = useSettings();

  return (
    <View style={styles.container}>
      <View style={[styles.hero, { backgroundColor: colors.white }]}>
        <SkeletonBlock width={54} height={54} radius={27} style={{ marginBottom: 14 }} />
        <SkeletonBlock width="62%" height={28} radius={10} style={{ marginBottom: 10 }} />
        <SkeletonBlock width="88%" height={16} radius={8} style={{ marginBottom: 8 }} />
        <SkeletonBlock width="76%" height={16} radius={8} />
      </View>

      <View style={styles.statsRow}>
        {Array.from({ length: 3 }).map((_, index) => (
          <View key={index} style={[styles.statCard, { backgroundColor: colors.white }]}>
            <SkeletonBlock width="42%" height={24} radius={8} style={{ marginBottom: 10 }} />
            <SkeletonBlock width="68%" height={12} radius={8} />
          </View>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: colors.white }]}>
        <SkeletonBlock width="42%" height={18} radius={8} style={{ marginBottom: 16 }} />
        {Array.from({ length: 3 }).map((_, index) => (
          <SkeletonBlock key={index} width="100%" height={74} radius={16} style={{ marginBottom: 12 }} />
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: colors.white }]}>
        <SkeletonBlock width="34%" height={18} radius={8} style={{ marginBottom: 12 }} />
        <SkeletonBlock width="100%" height={120} radius={18} />
      </View>

      <Text style={[styles.caption, { color: colors.gray600 }]}>{t('home.loadingOverview')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 24,
  },
  hero: {
    borderRadius: 28,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
});
