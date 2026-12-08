import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  Modal,
  TouchableWithoutFeedback,
  Platform,
  useWindowDimensions,
  ScrollView,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import BrandLogo from '../brand/BrandLogo';
import { getTheme } from '../../styles/colors';
import { elevation, radius, spacing, type } from '../../styles/tokens';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import RouteStripe from '../ui/RouteStripe';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useGuestUsage } from '../../hooks/useGuestUsage';
import {
  PASSENGER_NAV_SECTIONS,
  DRIVER_NAV_SECTIONS,
  NavSection,
  NavItem,
} from '../../navigation/appStructure';

/** Misma fuente que la pantalla de ajustes, para que las dos no se contradigan al publicar. */
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

interface HamburgerMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onItemPress: (key: string) => void;
  activeItem: string;
  isAnonymous?: boolean;
  onLogout?: () => void;
  driverMode?: string;
  onExitDriverMode?: () => void;
  /** Cuando el invitado agotó su cupo, permite ir a la pantalla de registro. */
  onGoToAuth?: () => void;
}

const HamburgerMenu: React.FC<HamburgerMenuProps> = ({
  isOpen,
  onToggle,
  onItemPress,
  activeItem,
  isAnonymous = false,
  onLogout,
  driverMode,
  onExitDriverMode,
  onGoToAuth,
}) => {
  const { theme, t } = useSettings();
  const { profile } = useAuth();
  const guestUsage = useGuestUsage('eta');
  const colors = getTheme(theme === 'dark');
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Con tope: en tablet y escritorio un 85 % del ancho era un panel gigante.
  const menuWidth = Math.min(screenWidth * 0.86, 344);
  const slideAnim = useRef(new Animated.Value(-menuWidth)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  const isInDriverMode = driverMode === 'driver' && profile?.role === 'driver';
  const userRole = profile?.role || (isAnonymous ? 'anonymous' : 'passenger');

  const sections: NavSection[] = isInDriverMode
    ? DRIVER_NAV_SECTIONS
    : PASSENGER_NAV_SECTIONS.filter(
        (section) =>
          !section.visibleFor || section.visibleFor.includes(userRole as any),
      );

  const handleItemPress = useCallback((item: NavItem) => {
    if (item.key === 'logout' && onLogout) {
      onLogout();
      onToggle();
    } else if (item.key === 'exit-driver-mode' && onExitDriverMode) {
      onExitDriverMode();
      onToggle();
    } else {
      onItemPress(item.key);
      onToggle();
    }
  }, [onLogout, onExitDriverMode, onItemPress, onToggle]);

  // Cerrar menú con Escape en web
  useEffect(() => {
    if (Platform.OS !== 'web' || !isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onToggle();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onToggle]);

  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
    }
    const animation = Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: isOpen ? 0 : -menuWidth,
        duration: 250,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(overlayOpacity, {
        toValue: isOpen ? 1 : 0,
        duration: 250,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished && !isOpen) setShouldRender(false);
    });
    return () => animation.stop();
  }, [isOpen, menuWidth, overlayOpacity, slideAnim]);

  const getRoleLabel = (): string => {
    // El menú del conductor solo se abre con el servicio detenido, así que no
    // afirmamos "En servicio" (sería falso): mostramos el modo activo.
    if (isInDriverMode) return t('auth.driverRole');
    if (profile?.role === 'driver') return t('auth.driverRole');
    if (profile?.role === 'admin') return t('auth.adminRole');
    if (isAnonymous) {
      if (guestUsage.exhausted) return t('auth.guestTrialExhaustedShort');
      return `${t('auth.guestTrialBadge')}`;
    }
    return t('auth.passengerRole');
  };

  const getRoleIcon = (): string => {
    if (isInDriverMode) return 'car';
    if (profile?.role === 'driver') return 'bus';
    if (profile?.role === 'admin') return 'shield-checkmark';
    return 'person';
  };

  const getDisplayName = (): string => {
    // En modo conductor priorizamos el nombre real; el bus va como subtítulo.
    if (isInDriverMode) return profile?.name || t('auth.driverRole');
    return profile?.name || 'BusNow';
  };

  const getDisplaySubtitle = (): string => {
    if (isInDriverMode) {
      return profile?.busNumber
        ? `${t('driver.busBadgePrefix')}${profile.busNumber}`
        : `${t('driver.busUnassigned')}`;
    }
    if (profile?.role === 'driver') {
      return `${t('auth.driverRole')} · Bus ${profile?.busNumber || ''}`;
    }
    if (profile?.role === 'admin') {
      return t('auth.adminRole');
    }
    if (isAnonymous) {
      return guestUsage.exhausted
        ? t('auth.guestLockedTitle')
        : `${guestUsage.remaining}/${guestUsage.limit} ${t('auth.guestTrialRemainingSuffix')}`;
    }
    return profile?.email || `${t('driver.travelCompanion')}`;
  };

  /** Traducciones para labels del menú, indexadas por item.key. */
  const menuLabelKey: Record<string, string> = {
    map: 'menu.items.map.label',
    routes: 'menu.items.routes.label',
    login: 'menu.items.login.label',
    favorites: 'menu.items.favorites.label',
    'search-history': 'menu.items.history.label',
    profile: 'menu.items.profile.label',
    settings: 'menu.items.settings.label',
    driver: isInDriverMode ? 'menu.items.servicePanel.label' : 'menu.items.activateDriver.label',
    faq: 'menu.items.faq.label',
    'exit-driver-mode': 'menu.items.exitDriver.label',
    logout: 'menu.items.logout.label',
  };
  const menuHintKey: Record<string, string> = {
    map: 'menu.items.map.hint',
    routes: 'menu.items.routes.hint',
    login: 'menu.items.login.hint',
    favorites: 'menu.items.favorites.hint',
    'search-history': 'menu.items.history.hint',
    profile: 'menu.items.profile.hint',
    settings: 'menu.items.settings.hint',
    driver: isInDriverMode ? 'menu.items.servicePanel.hint' : 'menu.items.activateDriver.hint',
    faq: 'menu.items.faq.hint',
    'exit-driver-mode': 'menu.items.exitDriver.hint',
    logout: 'menu.items.logout.hint',
  };

  /** Traduce el título de sección del menú. */
  const sectionTitle = (raw: string): string => {
    const map: Record<string, string> = {
      'Navegación': 'menu.sections.navigation',
      'Sesión': 'menu.sections.session',
      'Mi Cuenta': 'menu.sections.account',
      'Conductor': 'menu.sections.driver',
      'Operación': 'menu.sections.operation',
      'Cuenta y ayuda': 'menu.sections.accountHelp',
    };
    const key = map[raw];
    return key ? t(key) : raw;
  };

  if (!shouldRender && !isOpen) return null;

  const MenuContent = (
    <>
      <TouchableWithoutFeedback onPress={onToggle}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: overlayOpacity }]} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.drawer,
          { width: menuWidth, backgroundColor: colors.surface, transform: [{ translateX: slideAnim }] },
        ]}
      >
        <View style={[styles.header, { backgroundColor: colors.header, paddingTop: insets.top + spacing.md }]}>
          <StatusBar style="light" />
          <View style={styles.headerTop}>
            <BrandLogo surface="dark" width={96} withClearSpace={false} />
            <View style={styles.headerActions}>
              <IconButton
                icon="settings-outline"
                label={t('settings.title')}
                onPress={() => {
                  onItemPress('settings');
                  onToggle();
                }}
                color={colors.onHeader}
                backgroundColor={colors.headerControl}
              />
              <IconButton icon="close" label={t('common.close')} onPress={onToggle} color={colors.onHeader} backgroundColor={colors.headerControl} />
            </View>
          </View>

          <View style={styles.userRow}>
            <View style={[styles.avatar, { backgroundColor: isInDriverMode ? colors.accent : colors.headerControl }]}>
              <Ionicons name={getRoleIcon() as any} size={22} color={isInDriverMode ? colors.onAccent : colors.onHeader} />
            </View>
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.onHeader }]} numberOfLines={1}>
                {getDisplayName()}
              </Text>
              <Text style={[type.caption, { color: colors.onHeaderMuted }]} numberOfLines={2}>
                {getDisplaySubtitle()}
              </Text>
            </View>
          </View>

          <View style={styles.badgeRow}>
            <RouteStripe />
            <Text style={[type.overline, { color: colors.onHeader }]}>{getRoleLabel()}</Text>
          </View>
        </View>

        <ScrollView style={styles.flex} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {sections.map((section) => (
            <View key={section.title}>
              <Text style={[type.overline, styles.sectionTitle, { color: colors.textMuted }]}>
                {sectionTitle(section.title)}
              </Text>

              {section.items.map((item) => {
                const isActive = item.key === activeItem;
                const danger = item.tone === 'danger';
                const tint = danger ? colors.error : colors.primaryText;

                return (
                  <Pressable
                    key={item.key}
                    onPress={() => handleItemPress(item)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    style={({ pressed }) => [
                      styles.item,
                      { backgroundColor: isActive || pressed ? colors.primarySoft : 'transparent' },
                    ]}
                  >
                    <View style={[styles.marker, isActive && { backgroundColor: colors.accent }]} />
                    <View
                      style={[
                        styles.itemIcon,
                        { backgroundColor: isActive ? colors.primary : danger ? colors.errorSoft : colors.surfaceAlt },
                      ]}
                    >
                      <Ionicons name={item.icon as any} size={19} color={isActive ? colors.onPrimary : tint} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={[type.bodyStrong, { color: danger ? colors.error : colors.text }]}>
                        {menuLabelKey[item.key] ? t(menuLabelKey[item.key]) : item.label}
                      </Text>
                      {menuHintKey[item.key] ? (
                        <Text style={[styles.hint, { color: colors.textMuted }]}>{t(menuHintKey[item.key])}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: insets.bottom + spacing.md }]}>
          {isAnonymous && guestUsage.exhausted && onGoToAuth ? (
            <Button label={t('auth.guestLockedCreateAccount')} onPress={onGoToAuth} />
          ) : null}
          <Text style={[styles.version, { color: colors.textMuted }]}>
            BusNow v{APP_VERSION} · {t('settings.appTagline')}
          </Text>
          <Text style={[styles.version, { color: colors.textMuted }]}>{t('settings.createdBy')}</Text>
        </View>
      </Animated.View>
    </>
  );

  // Usar Modal en todas las plataformas para aislar el menú de re-renders del padre
  // y posicionarlo al nivel del viewport (evita overflow: hidden, SafeAreaProvider, etc.).
  return (
    <Modal
      visible={shouldRender || isOpen}
      transparent
      animationType="none"
      statusBarTranslucent
      // Sin esto, en Android el botón físico de retroceso con el menú abierto cierra la app
      // entera en lugar del menú.
      onRequestClose={() => {
        if (isOpen) {
          onToggle();
        }
      }}
    >
      <View style={styles.flex}>{MenuContent}</View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, ...elevation.overlay },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.md, borderBottomRightRadius: radius.xl },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  list: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  sectionTitle: { paddingHorizontal: 12, paddingTop: spacing.md, paddingBottom: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingRight: 12, borderRadius: radius.md },
  marker: { width: 4, height: 28, borderRadius: 2 },
  itemIcon: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12, lineHeight: 16 },
  footer: { borderTopWidth: 1, paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  version: { fontSize: 11, textAlign: 'center' },
});

export default HamburgerMenu;
