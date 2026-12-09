import { showAlert } from '../services/appAlert';
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Linking, Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import BrandLogo from '../components/brand/BrandLogo';
import { CommonStyles } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import type { PreferenceMode } from '../context/SettingsContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuth } from '../context/AuthContext';
import { AppNavigation } from '../types/navigation';
import AppHeader from '../components/ui/AppHeader';
import { contentWidth } from '../styles/tokens';
import { useWideWeb } from '../hooks/useWideWeb';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import SettingsGroup from '../features/settings/components/SettingsGroup';
import SettingsRow from '../features/settings/components/SettingsRow';
import { SUPPORT_EMAIL } from '../features/settings/content/legal';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
} from '../services/notificationService';

interface SettingsScreenProps {
  navigation: AppNavigation;
}

// Versión leída de la config de Expo (app.json/EAS) para no mantenerla a mano.
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const COPYRIGHT_YEAR = new Date().getFullYear();

export default function SettingsScreen({ navigation }: SettingsScreenProps) {
  const { language, theme, preferenceMode, setLanguage, setTheme, setPreferenceMode, t } = useSettings();
  const wideWeb = useWideWeb();
  const { horizontalPadding } = useResponsiveLayout();
  const { colors } = useAppTheme();

  // Opciones del selector de modo de visualización (icono + color por modo).
  const preferenceOptions: Array<{ mode: PreferenceMode; icon: string; iconColor: string }> = [
    { mode: 'eta_only', icon: 'time-outline', iconColor: colors.primaryText },
    { mode: 'map_only', icon: 'map-outline', iconColor: colors.primaryText },
    { mode: 'both', icon: 'layers-outline', iconColor: colors.primaryText },
  ];
  const { isAnonymous, signOut } = useAuth();
  const isDark = theme === 'dark';
  const notificationsSupported = Platform.OS !== 'web';

  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadNotificationState = async () => {
      if (!notificationsSupported) {
        setNotificationsLoading(false);
        return;
      }
      try {
        const permissionState = await getNotificationPermissionState();
        if (mounted) {
          setNotificationsEnabled(permissionState === 'granted');
        }
      } catch (error) {
        console.warn('No se pudo leer el estado de notificaciones', error);
      } finally {
        if (mounted) {
          setNotificationsLoading(false);
        }
      }
    };

    void loadNotificationState();
    return () => {
      mounted = false;
    };
  }, [notificationsSupported]);

  const toggleLanguage = () => setLanguage(language === 'es' ? 'en' : 'es');
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');

  const toggleNotifications = async () => {
    if (notificationsLoading) return;

    if (notificationsEnabled) {
      showAlert(t('settings.notifications'), t('settings.notificationsDisableHint'));
      return;
    }

    setNotificationsLoading(true);
    try {
      const permissionState = await requestNotificationPermission();
      setNotificationsEnabled(permissionState === 'granted');
      if (permissionState !== 'granted') {
        showAlert(t('settings.notifications'), t('settings.notificationsDeniedHint'));
      }
    } finally {
      setNotificationsLoading(false);
    }
  };

  const handleContact = async () => {
    const subject = encodeURIComponent('BusNow — Soporte');
    const url = `mailto:${SUPPORT_EMAIL}?subject=${subject}`;
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        showAlert(t('settings.contact'), `${SUPPORT_EMAIL}`);
      }
    } catch {
      showAlert(t('settings.contact'), `${SUPPORT_EMAIL}`);
    }
  };

  const handleLogout = () => {
    showAlert(t('settings.logout'), t('settings.logoutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.logout'),
        style: 'destructive',
        onPress: () => {
          void signOut();
          navigation.navigate('map');
        },
      },
    ]);
  };

  // En la web ancha va en la columna izquierda, que si no queda mucho más corta que la derecha.
  const legalGroup = (
    <SettingsGroup colors={colors} title={t('settings.sectionLegal')}>
      <SettingsRow
        colors={colors}
        icon="shield-checkmark-outline"
        iconColor={colors.primaryText}
        title={t('settings.privacyPolicy')}
        variant="nav"
        onPress={() => navigation.navigate('privacy')}
      />
      <SettingsRow
        colors={colors}
        icon="document-text-outline"
        iconColor={colors.primaryText}
        title={t('settings.terms')}
        variant="nav"
        onPress={() => navigation.navigate('terms')}
        isLast
      />
    </SettingsGroup>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <AppHeader
        title={t('settings.title')}
        onBack={wideWeb ? undefined : () => (navigation.goBack ? navigation.goBack() : navigation.navigate('map'))}
        maxWidth={wideWeb ? contentWidth.list : undefined}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: wideWeb ? horizontalPadding : CommonStyles.spacing.md,
          paddingTop: CommonStyles.spacing.lg,
          paddingBottom: CommonStyles.spacing.xxl,
          width: '100%', maxWidth: wideWeb ? contentWidth.list : contentWidth.reading, alignSelf: 'center',
        }}
      >
        <View style={wideWeb ? styles.columns : undefined}>
        <View style={wideWeb ? styles.column : undefined}>
        {/* PANTALLA DE INICIO: en la web ancha el mapa siempre va con su panel lateral, así que
            elegir entre mapa y tiempos de llegada no cambiaría nada. */}
        {wideWeb ? null : (
        <SettingsGroup
          colors={colors}
          title={t('settings.sectionDisplayMode')}
          footer={t('settings.displayModeFooter')}
        >
          {preferenceOptions.map((option, index) => (
            <SettingsRow
              key={option.mode}
              colors={colors}
              icon={option.icon}
              iconColor={option.iconColor}
              title={t(`settings.displayMode_${option.mode}_title`)}
              subtitle={t(`settings.displayMode_${option.mode}_desc`)}
              variant="select"
              selected={preferenceMode === option.mode}
              onPress={() => void setPreferenceMode(option.mode)}
              isLast={index === preferenceOptions.length - 1}
            />
          ))}
        </SettingsGroup>
        )}

        {/* PREFERENCIAS */}
        <SettingsGroup colors={colors} title={t('settings.sectionPreferences')}>
          <SettingsRow
            colors={colors}
            icon="language-outline"
            iconColor={colors.primaryText}
            title={t('settings.language')}
            variant="value"
            value={language === 'es' ? t('settings.spanish') : t('settings.english')}
            onPress={toggleLanguage}
          />
        </SettingsGroup>

        {/* APARIENCIA */}
        <SettingsGroup colors={colors} title={t('settings.sectionAppearance')}>
          <SettingsRow
            colors={colors}
            icon={isDark ? 'moon-outline' : 'sunny-outline'}
            iconColor={colors.primaryText}
            title={t('settings.theme')}
            subtitle={isDark ? t('settings.darkInterfaceActive') : t('settings.lightInterfaceActive')}
            variant="toggle"
            switchValue={isDark}
            onToggle={toggleTheme}
            isLast={!notificationsSupported}
          />
          {notificationsSupported ? (
            <SettingsRow
              colors={colors}
              icon="notifications-outline"
              iconColor={colors.primaryText}
              title={t('settings.busArrivalTitle')}
              subtitle={t('settings.busArrivalSubtitle')}
              variant="toggle"
              switchValue={notificationsEnabled}
              onToggle={() => void toggleNotifications()}
              disabled={notificationsLoading}
              isLast
            />
          ) : null}
        </SettingsGroup>

        {wideWeb ? legalGroup : null}
        </View>
        <View style={wideWeb ? styles.column : undefined}>
        {/* CUENTA (solo autenticado) */}
        {!isAnonymous ? (
          <SettingsGroup colors={colors} title={t('settings.sectionAccount')}>
            <SettingsRow
              colors={colors}
              icon="person-outline"
              iconColor={colors.primaryText}
              title={t('settings.myProfile')}
              variant="nav"
              onPress={() => navigation.navigate('profile')}
            />
            <SettingsRow
              colors={colors}
              icon="log-out-outline"
              iconColor={colors.error}
              titleColor={colors.error}
              title={t('settings.logout')}
              variant="nav"
              onPress={handleLogout}
              isLast
            />
          </SettingsGroup>
        ) : null}

        {/* AYUDA Y SOPORTE */}
        <SettingsGroup colors={colors} title={t('settings.sectionSupport')}>
          {!isAnonymous ? (
            <>
              <SettingsRow
                colors={colors}
                icon="megaphone-outline"
                iconColor={colors.primaryText}
                title={t('notices.title')}
                variant="nav"
                onPress={() => navigation.navigate('notices')}
              />
              <SettingsRow
                colors={colors}
                icon="chatbubbles-outline"
                iconColor={colors.primaryText}
                title={t('support.title')}
                variant="nav"
                onPress={() => navigation.navigate('support')}
              />
            </>
          ) : null}
          <SettingsRow
            colors={colors}
            icon="help-circle-outline"
            iconColor={colors.primaryText}
            title={t('settings.faq')}
            variant="nav"
            onPress={() => navigation.navigate('faq')}
          />
          <SettingsRow
            colors={colors}
            icon="mail-outline"
            iconColor={colors.primaryText}
            title={t('settings.contact')}
            subtitle={SUPPORT_EMAIL}
            variant="external"
            onPress={() => void handleContact()}
            isLast
          />
        </SettingsGroup>

        {wideWeb ? null : legalGroup}

        {/* ACERCA DE */}
        <View style={styles.about}>
          {/* El logo ya contiene el nombre, así que aquí no se repite en texto. */}
          <BrandLogo width={140} style={styles.aboutLogo} />
          <Text style={[styles.aboutMeta, { color: colors.gray500 }]}>
            {`v${APP_VERSION}`}
          </Text>
          <Text style={[styles.aboutMeta, { color: colors.gray500 }]}>
            {t('settings.appTagline')}
          </Text>
          <Text style={[styles.aboutMeta, { color: colors.textMuted }]}>{`© ${COPYRIGHT_YEAR} BusNow Team`}</Text>
          <Text style={[styles.aboutMeta, { color: colors.textMuted }]}>{t('settings.createdBy')}</Text>
        </View>
        </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: CommonStyles.spacing.lg },
  column: { flex: 1, minWidth: 0 },
  about: {
    alignItems: 'center',
    paddingVertical: CommonStyles.spacing.lg,
  },
  aboutLogo: {
    marginBottom: CommonStyles.spacing.xs,
  },
  aboutMeta: {
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
});
