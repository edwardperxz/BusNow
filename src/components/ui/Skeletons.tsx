import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import SkeletonBlock from './SkeletonBlock';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSettings } from '../../context/SettingsContext';

/** Envoltorio de todo esqueleto: el lector de pantalla oye "cargando" en vez de bloques vacíos. */
export function SkeletonGroup({
  label,
  style,
  children,
}: {
  label?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { t } = useSettings();

  return (
    <View
      style={style}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? t('common.loading')}
      accessibilityState={{ busy: true }}
    >
      {children}
    </View>
  );
}

interface SkeletonListProps {
  count?: number;
  /** Con tarjeta alrededor de cada fila; sin ella, filas sueltas dentro de un panel. */
  framed?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/** Lista de filas icono + dos líneas: favoritos, historial, búsquedas y paradas cercanas. */
export function SkeletonList({ count = 4, framed = true, label, style }: SkeletonListProps) {
  const { colors } = useAppTheme();

  return (
    <SkeletonGroup label={label} style={[styles.list, style]}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[
            styles.row,
            framed && [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }],
          ]}
        >
          <SkeletonBlock width={40} height={40} radius={10} />
          <View style={styles.lines}>
            <SkeletonBlock width={index % 2 ? '58%' : '72%'} height={14} />
            <SkeletonBlock width={index % 2 ? '44%' : '36%'} height={11} />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  list: { alignSelf: 'stretch', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { borderRadius: 12, borderWidth: 1, padding: 14 },
  lines: { flex: 1, gap: 8 },
});
