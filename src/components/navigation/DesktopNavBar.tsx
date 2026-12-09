import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import BrandLogo from '../brand/BrandLogo';
import { getTheme } from '../../styles/colors';
import { radius, spacing, type } from '../../styles/tokens';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { DRIVER_NAV_SECTIONS, PASSENGER_NAV_SECTIONS, type NavItem, type NavSection } from '../../navigation/appStructure';
import { navLabelKey } from '../../navigation/navLabels';

interface DesktopNavBarProps {
  activeItem: string;
  onItemPress: (key: string) => void;
  isAnonymous?: boolean;
  onLogout?: () => void;
  driverMode?: string;
  onExitDriverMode?: () => void;
  /** Con el servicio del conductor activo no se puede salir del panel: los destinos se desactivan. */
  locked?: boolean;
}

/** Por debajo de este ancho los destinos secundarios se quedan solo con su icono. */
const COMPACT_BELOW = 1200;

/**
 * Navegación de la web ancha: barra superior fija con los mismos destinos que el menú lateral del
 * teléfono. Los principales (mapa, rutas o el panel del conductor) van a la izquierda junto a la
 * marca; cuenta, ajustes y sesión, a la derecha.
 */
export default function DesktopNavBar({
  activeItem,
  onItemPress,
  isAnonymous = false,
  onLogout,
  driverMode,
  onExitDriverMode,
  locked = false,
}: DesktopNavBarProps) {
  const { theme, t } = useSettings();
  const { profile } = useAuth();
  const colors = getTheme(theme === 'dark');
  const { width } = useWindowDimensions();
  const compact = width < COMPACT_BELOW;

  const isInDriverMode = driverMode === 'driver' && profile?.role === 'driver';
  const userRole = profile?.role || (isAnonymous ? 'anonymous' : 'passenger');
  const sections: NavSection[] = isInDriverMode
    ? DRIVER_NAV_SECTIONS
    : PASSENGER_NAV_SECTIONS.filter(
        (section) => !section.visibleFor || section.visibleFor.includes(userRole as never)
      );
  const [primary, ...rest] = sections;
  const secondary = rest.flatMap((section) => section.items);
  // El invitado no tiene sección de cuenta, pero Configuración (idioma, tema) debe seguir a mano,
  // igual que en el engranaje del menú del teléfono.
  if (!secondary.some((item) => item.key === 'settings')) {
    const at = secondary.findIndex((item) => item.key === 'login' || item.key === 'logout');
    const settings: NavItem = { key: 'settings', label: 'settings', icon: 'settings-outline' };
    secondary.splice(at < 0 ? secondary.length : at, 0, settings);
  }

  const labelFor = (item: NavItem) => {
    const key = navLabelKey(item.key, isInDriverMode);
    return key ? t(key) : item.label;
  };

  const press = (item: NavItem) => {
    if (item.key === 'logout' && onLogout) onLogout();
    else if (item.key === 'exit-driver-mode' && onExitDriverMode) onExitDriverMode();
    else onItemPress(item.key);
  };

  const renderItem = (item: NavItem, showLabel: boolean) => {
    // La pantalla de acceso se llama 'auth'; en la barra la representa "Iniciar sesión".
    const active = item.key === activeItem || (item.key === 'login' && activeItem === 'auth');
    // Destacado en ámbar mientras no se esté ya en la pantalla de acceso.
    const isLogin = item.key === 'login' && !active;
    const label = labelFor(item);
    const disabled = locked && !active;
    return (
      <Pressable
        key={item.key}
        onPress={() => press(item)}
        disabled={disabled}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityState={{ selected: active, disabled }}
        style={(state) => {
          const hovered = (state as { hovered?: boolean }).hovered && !disabled;
          return [
            styles.item,
            disabled && styles.itemDisabled,
            !showLabel && styles.itemIconOnly,
            isLogin
              ? { backgroundColor: colors.accent }
              : { backgroundColor: active || hovered || state.pressed ? colors.headerControl : 'transparent' },
          ];
        }}
      >
        <Ionicons
          name={item.icon as never}
          size={18}
          color={isLogin ? colors.onAccent : item.tone === 'danger' ? '#FFB4A8' : colors.onHeader}
        />
        {showLabel ? (
          <Text
            style={[styles.label, { color: isLogin ? colors.onAccent : colors.onHeader }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        ) : null}
        {active && !isLogin ? <View style={[styles.activeBar, { backgroundColor: colors.accent }]} /> : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { backgroundColor: colors.header }]} accessibilityRole="header">
      <Pressable
        onPress={() => onItemPress(isInDriverMode ? 'driver' : 'map')}
        disabled={locked}
        accessibilityRole="link"
        accessibilityLabel="BusNow"
        style={styles.brand}
      >
        <BrandLogo surface="dark" width={64} withClearSpace={false} />
      </Pressable>

      <View style={styles.group} accessibilityRole="menubar">
        {primary?.items.map((item) => renderItem(item, true))}
      </View>

      <View style={styles.spacer} />

      <View style={styles.group}>
        {secondary.map((item) =>
          // Iniciar sesión siempre se lee entero: es la acción principal para un invitado.
          renderItem(item, item.key === 'login' || (!compact && !(isAnonymous && item.key === 'settings')))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    zIndex: 1000,
  },
  brand: {
    height: 64,
    justifyContent: 'center',
  },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  spacer: { flex: 1 },
  item: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  itemDisabled: { opacity: 0.4 },
  itemIconOnly: {
    width: 40,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
  label: {
    ...type.bodyStrong,
    fontSize: 14,
  },
  activeBar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: 2,
    height: 3,
    borderRadius: 2,
  },
});
