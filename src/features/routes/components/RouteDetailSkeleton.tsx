import React from 'react';
import { View, StyleSheet } from 'react-native';
import { getTheme } from '../../../styles/colors';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';

interface RouteDetailSkeletonProps {
  colors: ReturnType<typeof getTheme>;
}

export default function RouteDetailSkeleton({ colors }: RouteDetailSkeletonProps) {
  return (
    <SkeletonGroup style={styles.container}>
      <View style={[styles.mapPlaceholder, { backgroundColor: colors.white }]}>
        <SkeletonBlock width="100%" height={210} radius={18} style={{ opacity: 0.65 }} />
      </View>

      <View style={[styles.listPlaceholder, { backgroundColor: colors.white }]}>
        <SkeletonBlock width="45%" height={18} radius={8} style={{ marginBottom: 14 }} />
        {Array.from({ length: 5 }).map((_, index) => (
          <View key={index} style={styles.stopRow}>
            <SkeletonBlock width={32} height={32} radius={16} />
            <View style={styles.stopText}>
              <SkeletonBlock width="70%" height={16} radius={8} style={{ marginBottom: 8 }} />
              <SkeletonBlock width="45%" height={12} radius={8} />
            </View>
            <SkeletonBlock width={60} height={16} radius={8} />
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  mapPlaceholder: {
    height: 220,
    borderRadius: 18,
    marginBottom: 12,
    overflow: 'hidden',
  },
  listPlaceholder: {
    flex: 1,
    borderRadius: 18,
    padding: 16,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  stopText: {
    flex: 1,
    marginHorizontal: 12,
  },
});
