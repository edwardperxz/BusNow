import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getTheme } from '../../../styles/colors';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';

interface MapLoadingStateProps {
  colors: ReturnType<typeof getTheme>;
}

export default function MapLoadingState({ colors }: MapLoadingStateProps) {
  return (
    <View style={[styles.overlay, { backgroundColor: `${colors.white}F2` }]}>
      <View style={[styles.card, { backgroundColor: colors.white }]}>
        <SkeletonBlock width="58%" height={22} radius={8} style={{ marginBottom: 12 }} />
        <SkeletonBlock width="100%" height={16} radius={8} style={{ marginBottom: 8 }} />
        <SkeletonBlock width="84%" height={16} radius={8} style={{ marginBottom: 20 }} />
        <SkeletonBlock width="100%" height={220} radius={18} style={{ marginBottom: 16 }} />
        <View style={styles.row}>
          <SkeletonBlock width="30%" height={40} radius={12} />
          <SkeletonBlock width="30%" height={40} radius={12} />
          <SkeletonBlock width="30%" height={40} radius={12} />
        </View>
        <Text style={[styles.caption, { color: colors.gray600 }]}>Cargando mapa y rutas...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    borderRadius: 24,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
