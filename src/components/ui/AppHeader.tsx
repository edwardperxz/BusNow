import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useSettings } from '../../context/SettingsContext';
import { contentWidth, radius, spacing, type } from '../../styles/tokens';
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
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.header,
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <StatusBar style="light" />
      <View style={[styles.column, { maxWidth, paddingHorizontal: horizontalPadding }]}>
        <View style={styles.row}>
          {onBack ? (
            <IconButton icon="chevron-back" label={backLabel ?? t('common.back')} onPress={onBack} color={colors.onHeader} backgroundColor={colors.headerControl} />
          ) : onMenu ? (
            <IconButton icon="menu" label={t('common.openMenu')} onPress={onMenu} color={colors.onHeader} backgroundColor={colors.headerControl} />
          ) : reserveLeading ? (
            <View style={styles.leadingSpace} />
          ) : null}
          <View style={styles.titles}>
            <Text style={[type.title, { color: colors.onHeader }]} numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text style={[type.caption, { color: colors.onHeaderMuted }]} numberOfLines={2}>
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
  column: { width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  titles: { flex: 1 },
  leadingSpace: { width: 44, height: 44 },
  stripe: { marginTop: spacing.sm },
});
