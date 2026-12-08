import React from 'react';
import { View, StyleSheet } from 'react-native';
import { getTheme } from '../../../styles/colors';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { useSettings } from '../../../context/SettingsContext';

interface HomeSkeletonProps {
  colors: ReturnType<typeof getTheme>;
}

/** Calca la pantalla de inicio: tres cifras, título de sección, accesos y consejo. */
export default function HomeSkeleton({ colors }: HomeSkeletonProps) {
  const { t } = useSettings();
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };

  return (
    <SkeletonGroup label={t('home.loadingOverview')}>
      <View style={styles.statsRow}>
        {[0, 1, 2].map((index) => (
          <View key={index} style={[styles.statCard, surface]}>
            <SkeletonBlock width="46%" height={26} />
            <SkeletonBlock width="76%" height={11} />
          </View>
        ))}
      </View>

      <SkeletonBlock width="42%" height={18} style={styles.sectionTitle} />
      {[0, 1, 2].map((index) => (
        <View key={index} style={[styles.action, surface]}>
          <SkeletonBlock width={56} height={56} radius={12} />
          <View style={styles.actionText}>
            <SkeletonBlock width="55%" height={15} />
            <SkeletonBlock width="80%" height={12} />
          </View>
        </View>
      ))}

      <SkeletonBlock height={96} radius={18} style={styles.tip} />
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 32, paddingHorizontal: 8 },
  statCard: { flex: 1, borderRadius: 16, borderWidth: 1, paddingVertical: 16, alignItems: 'center', gap: 10 },
  sectionTitle: { marginBottom: 16, marginLeft: 4 },
  action: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, padding: 16, gap: 16, marginBottom: 16 },
  actionText: { flex: 1, gap: 8 },
  tip: { marginTop: 16 },
});
