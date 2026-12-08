import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { useAppTheme } from '../../../hooks/useAppTheme';

/** Si el mapa nunca avisa (sin red, error de teselas), el esqueleto no puede quedarse para siempre. */
const MAX_WAIT_MS = 8000;

export function useMapReady() {
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const timer = setTimeout(markReady, MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [markReady]);

  return [ready, markReady] as const;
}

const STREETS = [
  { top: '18%', rotate: '-8deg', height: 14 },
  { top: '39%', rotate: '5deg', height: 9 },
  { top: '61%', rotate: '-3deg', height: 18 },
  { top: '82%', rotate: '9deg', height: 9 },
] as const;

const AVENUES = [
  { left: '22%', rotate: '7deg', width: 9 },
  { left: '66%', rotate: '-12deg', width: 14 },
] as const;

/** Trama de calles que cubre el mapa mientras carga. No intercepta toques. */
export default function MapSkeleton() {
  const { colors } = useAppTheme();

  return (
    <View style={[styles.overlay, { backgroundColor: colors.gray100 }]}>
      <SkeletonGroup style={styles.fill}>
        {STREETS.map(({ top, rotate, height }) => (
          <SkeletonBlock key={top} width="130%" height={height} style={[styles.street, { top, transform: [{ rotate }] }]} />
        ))}
        {AVENUES.map(({ left, rotate, width }) => (
          <SkeletonBlock key={left} width={width} height="130%" style={[styles.avenue, { left, transform: [{ rotate }] }]} />
        ))}
      </SkeletonGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, overflow: 'hidden', zIndex: 1, pointerEvents: 'none' },
  fill: { flex: 1 },
  street: { position: 'absolute', left: '-15%' },
  avenue: { position: 'absolute', top: '-15%' },
});
