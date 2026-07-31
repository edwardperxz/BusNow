import React from 'react';
import { View, StyleSheet, ViewStyle, DimensionValue } from 'react-native';

interface SkeletonBlockProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}

export default function SkeletonBlock({ width = '100%', height = 16, radius = 12, style }: SkeletonBlockProps) {
  return <View style={[styles.block, { width, height, borderRadius: radius }, style]} />;
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: '#E5E7EB',
  },
});
