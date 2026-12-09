import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useSettings } from '../../context/SettingsContext';
import { contentWidth, radius, spacing, type } from '../../styles/tokens';
import { useWideWeb } from '../../hooks/useWideWeb';
import IconButton from './IconButton';
import RouteStripe from './RouteStripe';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  /** Botón atrás. Tiene prioridad sobre `onMenu`. */
  onBack?: () => void;
  onMenu?: () => void;
  backLabel?: string;
  right?: React.ReactNode;
  /** Deja el hueco del botón de menú flotante, para las vistas del mapa. */
  reserveLeading?: boolean;
  /** Ancho de la columna, para alinear la cabecera con el contenido. */
  maxWidth?: number;
  /** Contenido fijo bajo el título (buscador, filtros, resumen). */
  children?: React.ReactNode;
}

/**
 * En la web ancha la marca ya está en la barra de navegación superior, así que las cabeceras de
 * página sin contenido propio (buscador, resumen de la ruta) pasan a ser un título sobre el fondo de
 * la página: dos franjas verdes seguidas se leían como una sola cabecera gigante.
 */
export function useAppHeaderTone(hasChildren = false) {
  const { colors } = useAppTheme();
  const light = useWideWeb() && !hasChildren;
  return light
    ? { light, background: colors.background, text: colors.text, muted: colors.textMuted, control: colors.surfaceAlt, onControl: colors.primaryText }
    : { light, background: colors.header, text: colors.onHeader, muted: colors.onHeaderMuted, control: colors.headerControl, onControl: colors.onHeader };
}

/** Cabecera de marca común a todas las pantallas que no son el mapa. */
export default function AppHeader({
  title,
  subtitle,
  onBack,
  onMenu,
  backLabel,
  right,
  reserveLeading,
  maxWidth = contentWidth.reading,
  children,
}: AppHeaderProps) {
  const { t } = useSettings();
  const tone = useAppHeaderTone(Boolean(children));
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.header,
        tone.light && styles.headerLight,
        {
          backgroundColor: tone.background,
          paddingTop: insets.top + (tone.light ? spacing.lg : spacing.sm),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {tone.light ? null : <StatusBar style="light" />}
      <View style={[styles.column, { maxWidth, paddingHorizontal: horizontalPadding }]}>
        <View style={styles.row}>
          {onBack ? (
            <IconButton icon="chevron-back" label={backLabel ?? t('common.back')} onPress={onBack} color={tone.onControl} backgroundColor={tone.control} />
          ) : onMenu ? (
            <IconButton icon="menu" label={t('common.openMenu')} onPress={onMenu} color={tone.onControl} backgroundColor={tone.control} />
          ) : reserveLeading ? (
            <View style={styles.leadingSpace} />
          ) : null}
          <View style={styles.titles}>
            <Text style={[type.title, { color: tone.text }]} numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text style={[type.caption, { color: tone.muted }]} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
        <RouteStripe style={styles.stripe} />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    paddingBottom: spacing.md,
  },
  headerLight: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingBottom: spacing.sm,
  },
  column: { width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  titles: { flex: 1 },
  leadingSpace: { width: 44, height: 44 },
  stripe: { marginTop: spacing.sm },
});
