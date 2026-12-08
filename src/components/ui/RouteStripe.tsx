import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Brand } from '../../styles/colors';

/** Firma visual de BusNow: un tramo de ruta con su parada de salida y de llegada. */
export default function RouteStripe({ width = 56, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, { width }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.stop} />
      <View style={styles.line} />
      <View style={[styles.stop, styles.stopEnd]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  stop: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.amber500 },
  stopEnd: { backgroundColor: 'transparent', borderWidth: 2, borderColor: Brand.amber500 },
  line: { flex: 1, height: 3, backgroundColor: Brand.amber500 },
});
