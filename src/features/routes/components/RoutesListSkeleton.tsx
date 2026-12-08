import React from 'react';
import { View, StyleSheet } from 'react-native';
import { getTheme } from '../../../styles/colors';
import { radius, spacing } from '../../../styles/tokens';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';

interface RoutesListSkeletonProps {
  colors: ReturnType<typeof getTheme>;
  columns?: number;
  count?: number;
}

/** Calca `RouteCard`: letrero con código, nombre, recorrido y tarifas. */
export default function RoutesListSkeleton({ colors, columns = 1, count = 4 }: RoutesListSkeletonProps) {
  return (
    <SkeletonGroup style={styles.container}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={columns > 1 ? styles.cell : styles.full}>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.top}>
              <SkeletonBlock width={52} height={48} radius={radius.sm} />
              <View style={styles.lines}>
                <SkeletonBlock width="70%" height={17} />
                <SkeletonBlock width="30%" height={12} />
              </View>
            </View>
            <View style={styles.lines}>
              <SkeletonBlock width="58%" height={12} />
              <SkeletonBlock width="46%" height={12} />
            </View>
            <View style={[styles.fares, { borderTopColor: colors.border }]}>
              <SkeletonBlock width={90} height={20} />
              <SkeletonBlock width={90} height={20} />
            </View>
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  full: { width: '100%' },
  cell: { width: '50%', paddingHorizontal: 6 },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.md, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lines: { flex: 1, gap: 8 },
  fares: { flexDirection: 'row', gap: spacing.lg, borderTopWidth: 1, paddingTop: 12 },
});
