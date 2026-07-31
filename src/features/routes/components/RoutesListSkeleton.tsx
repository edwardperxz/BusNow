import React from 'react';
import { View, StyleSheet } from 'react-native';
import { getTheme } from '../../../styles/colors';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';

interface RoutesListSkeletonProps {
  colors: ReturnType<typeof getTheme>;
  count?: number;
}

export default function RoutesListSkeleton({ colors, count = 4 }: RoutesListSkeletonProps) {
  return (
    <View style={styles.container}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={[styles.card, { backgroundColor: colors.white }]}>
          <SkeletonBlock width="55%" height={24} radius={8} style={{ marginBottom: 10 }} />
          <SkeletonBlock width="72%" height={14} radius={8} style={{ marginBottom: 18 }} />
          <View style={styles.row}>
            <SkeletonBlock width="28%" height={36} radius={10} />
            <SkeletonBlock width="22%" height={36} radius={10} />
            <SkeletonBlock width="18%" height={36} radius={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    marginTop: 12,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
});
