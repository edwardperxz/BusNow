import React, { useEffect } from 'react';
import { AccessibilityInfo, Animated, DimensionValue, Platform, StyleProp, ViewStyle } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';

interface SkeletonBlockProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  /** Solo para superficies que no siguen el fondo normal del tema. */
  color?: string;
  style?: StyleProp<ViewStyle>;
}

// Un único latido compartido: todos los bloques van a la par y solo corre una animación.
const pulse = new Animated.Value(1);
let mounted = 0;
let loop: Animated.CompositeAnimation | null = null;

const fadeTo = (toValue: number) =>
  Animated.timing(pulse, { toValue, duration: 650, useNativeDriver: Platform.OS !== 'web' });

function usePulse() {
  useEffect(() => {
    mounted += 1;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (reduceMotion || loop || mounted === 0) return;
        loop = Animated.loop(Animated.sequence([fadeTo(0.4), fadeTo(1)]));
        loop.start();
      });

    return () => {
      mounted -= 1;
      if (mounted > 0) return;
      loop?.stop();
      loop = null;
      pulse.setValue(1);
    };
  }, []);
}

export default function SkeletonBlock({ width = '100%', height = 16, radius = 8, color, style }: SkeletonBlockProps) {
  const { colors } = useAppTheme();
  usePulse();

  return (
    <Animated.View
      style={[{ width, height, borderRadius: radius, backgroundColor: color ?? colors.gray200, opacity: pulse }, style]}
    />
  );
}
