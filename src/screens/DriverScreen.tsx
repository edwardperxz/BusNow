import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
  ActivityIndicator,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import * as Location from 'expo-location';
import { getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import busTrackingService from '../services/firebaseBusTracking';
import { useRoutesData } from '../features/routes/hooks/useRoutesData';
import { DriverTrackingScheduler } from '../services/driverTrackingScheduler';
import { RUNTIME_CONFIG } from '../config/runtimeConfig';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

export default function DriverScreen() {
  const { theme, t } = useSettings();
  const { profile, signOut, updateUserProfile } = useAuth();
  const colors = getTheme(theme === 'dark');
  const { routes, loading: loadingRoutes, error: routesError, refetch: refetchRoutes } = useRoutesData();
  const { horizontalPadding, contentMaxWidth, cardPadding, titleSize, subtitleSize, isSmallPhone } = useResponsiveLayout();

  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<Location.LocationObject | null>(null);
  const [subscription, setSubscription] = useState<Location.LocationSubscription | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState(profile?.currentRouteId ?? '');
  const schedulerRef = useRef<DriverTrackingScheduler | null>(null);

  useEffect(() => {
    setSelectedRouteId(profile?.currentRouteId ?? '');
  }, [profile?.currentRouteId]);

  const stopTracking = (options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    const busId = String(profile?.busNumber || '').trim();
    if (busId && selectedRouteId && currentLocation) {
      void busTrackingService.sendDriverLocation(
        busId,
        selectedRouteId,
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        currentLocation.coords.heading || undefined,
        currentLocation.coords.speed ? currentLocation.coords.speed * 3.6 : undefined,
        'inactive'
      );
    }

    if (schedulerRef.current) {
      schedulerRef.current.stop();
      schedulerRef.current = null;
    }

    if (subscription) {
      subscription.remove();
      setSubscription(null);
    }
    setIsTracking(false);
    if (!silent) {
      Alert.alert(t('driver.serviceStoppedTitle'), t('driver.serviceStoppedMessage'));
    }
  };

  useEffect(() => {
    return () => {
      if (schedulerRef.current) {
        schedulerRef.current.stop();
      }
      if (subscription) {
        subscription.remove();
      }
    };
  }, [subscription]);

  const handleSelectRoute = async (routeId: string) => {
    setSelectedRouteId(routeId);
    try {
      await updateUserProfile({ currentRouteId: routeId });
    } catch (error) {
      console.error('No se pudo guardar la ruta del conductor', error);
    }
  };

  const startTracking = async () => {
    try {
      const busId = String(profile?.busNumber || '').trim();
      if (!busId) {
        Alert.alert(t('common.error'), t('driver.busRequired'));
        return;
      }

      if (!selectedRouteId) {
        Alert.alert(t('common.error'), t('driver.routeRequired'));
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('common.error'), t('driver.permissionDenied'));
        return;
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCurrentLocation(loc);

      const scheduler = new DriverTrackingScheduler(
        async ({ latitude, longitude, heading, speed }) => {
          await busTrackingService.sendDriverLocation(
            busId,
            selectedRouteId,
            latitude,
            longitude,
            heading,
            speed,
            'active'
          );
        },
        {
          onError: (error) => {
            console.warn('Driver tracking scheduler error', error);
          },
        }
      );

      schedulerRef.current = scheduler;
      scheduler.start();
      scheduler.queueLocation(
        {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          heading: loc.coords.heading || undefined,
          speed: loc.coords.speed ? loc.coords.speed * 3.6 : undefined,
        },
        { sendImmediately: true }
      );

      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: Math.min(4000, RUNTIME_CONFIG.tracking.updateIntervalMs),
          distanceInterval: Math.max(2, Math.floor(RUNTIME_CONFIG.tracking.minDistanceMeters / 2)),
        },
        (newLocation) => {
          setCurrentLocation(newLocation);
          scheduler.queueLocation({
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            heading: newLocation.coords.heading || undefined,
            speed: newLocation.coords.speed ? newLocation.coords.speed * 3.6 : undefined,
          });
        }
      );

      setSubscription(sub);
      setIsTracking(true);
      Alert.alert(t('driver.serviceStartedTitle'), t('driver.serviceStartedMessage'));
    } catch (error) {
      console.error('Error iniciando tracking:', error);
      Alert.alert(t('common.error'), t('driver.startError'));
    }
  };

  const handleLogout = async () => {
    Alert.alert(t('driver.logoutTitle'), t('driver.logoutMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('driver.logoutConfirm'),
        style: 'destructive',
        onPress: async () => {
          stopTracking({ silent: true });
          await signOut();
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.gray100 }]}> 
      <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}> 
        <View style={[styles.headerChip, { backgroundColor: `${colors.primary}14` }]}> 
          <Text style={[styles.headerChipText, { color: colors.primary }]}>Operación en tiempo real</Text>
        </View>
        <Text style={[styles.headerTitle, { color: colors.gray900, fontSize: titleSize }]}>{t('driver.title')}</Text>
        <Text style={[styles.headerSubtitle, { color: colors.gray600, fontSize: subtitleSize }]}>
          {t('driver.welcome')}, {profile?.name}
        </Text>
        <View style={styles.headerMeta}>
          {profile?.busNumber ? (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.badgeText, { fontSize: isSmallPhone ? 12 : 14 }]}>{`${t('driver.busBadgePrefix')} ${profile.busNumber}`}</Text>
            </View>
          ) : null}
          <View style={[styles.statusPill, { backgroundColor: isTracking ? `${colors.busActive}18` : `${colors.busInactive}18` }]}>
            <View style={[styles.statusPillDot, { backgroundColor: isTracking ? colors.busActive : colors.busInactive }]} />
            <Text style={[styles.statusPillText, { color: isTracking ? colors.gray900 : colors.gray700 }]}> 
              {isTracking ? t('driver.inService') : t('driver.outOfService')}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            alignSelf: 'center',
            width: '100%',
          },
        ]}
        refreshControl={<RefreshControl refreshing={loadingRoutes} onRefresh={() => void refetchRoutes()} tintColor={colors.primary} />}
      >
        <View style={[styles.heroCard, { backgroundColor: colors.white, padding: cardPadding }]}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroLabel, { color: colors.gray600 }]}>{t('driver.serviceState')}</Text>
              <Text style={[styles.heroTitle, { color: colors.gray900 }]}>
                {isTracking ? t('driver.inService') : t('driver.outOfService')}
              </Text>
            </View>
            <View style={[styles.heroStatusDot, { backgroundColor: isTracking ? colors.busActive : colors.busInactive }]} />
          </View>
          <Text style={[styles.heroSubtitle, { color: colors.gray600 }]}>
            {isTracking ? t('driver.helpActive') : t('driver.helpInactive')}
          </Text>

          {currentLocation ? (
            <View style={styles.locationInfo}>
              <Text style={[styles.locationLabel, { color: colors.gray600 }]}>{t('driver.lastLocation')}</Text>
              <Text style={[styles.locationText, { color: colors.gray700 }]}>
                {currentLocation.coords.latitude.toFixed(6)}, {currentLocation.coords.longitude.toFixed(6)}
              </Text>
              {currentLocation.coords.speed !== null ? (
                <Text style={[styles.locationText, { color: colors.gray700 }]}>
                  {t('driver.speedLabel')}: {(currentLocation.coords.speed * 3.6).toFixed(1)} km/h
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={[styles.sectionCard, { backgroundColor: colors.white, padding: cardPadding }]}>
          <Text style={[styles.sectionLabel, { color: colors.gray600 }]}>{t('driver.assignedRouteTitle')}</Text>
          {loadingRoutes ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : routesError ? (
            <View style={styles.routesErrorContainer}>
              <Text style={[styles.routesErrorText, { color: '#B3261E' }]}>
                {t('driver.routesLoadError')}: {routesError instanceof Error ? routesError.message : String(routesError)}
              </Text>
              <Pressable
                onPress={() => void refetchRoutes()}
                style={[styles.retryButton, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.retryButtonText}>{t('driver.retryLoadRoutes')}</Text>
              </Pressable>
            </View>
          ) : routes.length === 0 ? (
            <Text style={[styles.routesEmptyText, { color: colors.gray600 }]}>{t('driver.noRoutesAvailable')}</Text>
          ) : (
            <View style={styles.routeList}>
              {routes.map((route) => {
                const selected = selectedRouteId === route.id;
                return (
                  <TouchableOpacity
                    key={route.id}
                    style={[
                      styles.routeChip,
                      {
                        backgroundColor: selected ? colors.primary : colors.gray100,
                        borderColor: selected ? colors.primary : colors.gray200,
                      },
                    ]}
                    onPress={() => handleSelectRoute(route.id)}
                  >
                    <Text style={{ color: selected ? '#FFFFFF' : colors.gray800, fontWeight: '700' }}>{route.name}</Text>
                    <Text style={{ color: selected ? 'rgba(255,255,255,0.8)' : colors.gray500, fontSize: 12 }}>
                      {route.code ?? route.id}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.mainButton, { backgroundColor: isTracking ? colors.busDelayed : colors.primary }]}
          onPress={() => {
            if (isTracking) {
              stopTracking();
              return;
            }

            void startTracking();
          }}
        >
          <Text style={styles.mainButtonText}>{isTracking ? t('driver.stopService') : t('driver.startService')}</Text>
        </TouchableOpacity>

        <Text style={[styles.helpText, { color: colors.gray600 }]}>
          {isTracking
            ? t('driver.helpActive')
            : t('driver.helpInactive')}
        </Text>
      </ScrollView>

      <TouchableOpacity
        style={[
          styles.logoutButton,
          {
            borderColor: colors.gray300,
            marginHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            alignSelf: 'center',
            width: '100%',
          },
        ]}
        onPress={handleLogout}
      >
        <Text style={[styles.logoutText, { color: colors.busDelayed }]}>{t('driver.logoutConfirm')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 20,
  },
  headerChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 10,
  },
  headerChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 16,
    marginBottom: 12,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  badgeText: {
    color: '#fff',
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  statusPillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EDEDED',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  heroStatusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionCard: {
    borderRadius: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EDEDED',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  locationInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  locationLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  locationText: {
    fontSize: 13,
    marginBottom: 2,
  },
  routeList: {
    gap: 10,
  },
  routesErrorContainer: {
    gap: 10,
    alignItems: 'flex-start',
  },
  routesErrorText: {
    fontSize: 13,
    lineHeight: 18,
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  routesEmptyText: {
    fontSize: 13,
    lineHeight: 18,
  },
  routeChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mainButton: {
    height: 64,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  mainButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
  helpText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  logoutButton: {
    marginBottom: 32,
    height: 56,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
