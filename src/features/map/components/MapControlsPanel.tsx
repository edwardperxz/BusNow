import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';

interface MapControlsPanelProps {
  colors: ReturnType<typeof getTheme>;
  busesCount: number;
  activeRouteName: string | null;
  hasMultipleRoutes: boolean;
  onPreviousRoute: () => void;
  onNextRoute: () => void;
  location: Location.LocationObject | null;
  onCenterUser: () => void;
  demoMode: boolean;
}

export default function MapControlsPanel({
  colors,
  busesCount,
  activeRouteName,
  hasMultipleRoutes,
  onPreviousRoute,
  onNextRoute,
  location,
  onCenterUser,
  demoMode,
}: MapControlsPanelProps) {
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const { isSmallPhone, isTablet, isDesktop, isLandscape } = useResponsiveLayout();

  const overlayInset = isDesktop ? 24 : isTablet ? 20 : isSmallPhone ? 10 : 16;
  const verticalGap = isLandscape ? 8 : isDesktop ? 14 : 12;
  const controlsTop = Math.max(overlayInset, insets.top + 8);
  const routeBadgeWidth = isDesktop ? 240 : isTablet ? 220 : isSmallPhone ? 164 : 190;
  const badgePaddingHorizontal = isDesktop ? 14 : isSmallPhone ? 10 : 12;
  const routeLabelSize = isDesktop ? 12 : 11;
  const routeNameSize = isDesktop ? 14 : isSmallPhone ? 12 : 13;
  const controlButtonSize = isDesktop ? 56 : isTablet ? 52 : isSmallPhone ? 44 : 50;
  const demoBannerLeft = isSmallPhone ? -44 : -60;

  return (
    <View
      style={[
        styles.mapControls,
        {
          right: overlayInset,
          top: controlsTop,
        },
      ]}
    >
      <View
        style={[
          styles.busCountBadge,
          {
            backgroundColor: colors.white,
            marginBottom: verticalGap,
            paddingHorizontal: badgePaddingHorizontal,
            borderColor: `${colors.primary}22`,
          },
        ]}
      >
        <Text style={[styles.busCountText, { color: colors.gray800, fontSize: isSmallPhone ? 13 : 14 }]}>
          {busesCount} {t('map.activeBusesCount')}
        </Text>
      </View>

      <View
        style={[
          styles.routeBadge,
          {
            backgroundColor: colors.white,
            width: routeBadgeWidth,
            marginBottom: verticalGap,
            paddingHorizontal: badgePaddingHorizontal,
            borderColor: `${colors.gray300}`,
          },
        ]}
      >
        <Text style={[styles.routeLabel, { color: colors.gray600, fontSize: routeLabelSize }]}>{t('map.currentRoute')}</Text>
        <Text style={[styles.routeName, { color: colors.gray900, fontSize: routeNameSize }]} numberOfLines={1}>
          {activeRouteName ?? '-'}
        </Text>

        {hasMultipleRoutes ? (
          <View style={styles.routeButtonsRow}>
            <TouchableOpacity style={[styles.routeButton, { borderColor: colors.gray300 }]} onPress={onPreviousRoute}>
              <Text style={[styles.routeButtonText, { color: colors.gray700 }]}>◀</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.routeButton, { borderColor: colors.gray300 }]} onPress={onNextRoute}>
              <Text style={[styles.routeButtonText, { color: colors.gray700 }]}>▶</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.routeStatusRow}>
            <Text style={[styles.routeStatusText, { color: colors.primary }]}>Ruta activa fija</Text>
          </View>
        )}
      </View>

      <View style={styles.controlButtons}>
        {location && (
          <TouchableOpacity
            style={[
              styles.controlButton,
              {
                backgroundColor: colors.white,
                width: controlButtonSize,
                height: controlButtonSize,
                borderRadius: controlButtonSize / 2,
                borderColor: `${colors.primary}22`,
              },
            ]}
            onPress={onCenterUser}
          >
            <Text style={[styles.controlButtonText, { fontSize: isSmallPhone ? 18 : 20 }]}>📍</Text>
          </TouchableOpacity>
        )}
      </View>

      {demoMode && (
        <View style={[styles.demoBanner, { backgroundColor: colors.accent, left: demoBannerLeft, top: insets.top > 0 ? 2 : 0 }]}>
          <Text style={styles.demoBannerText}>{t('map.demoMode')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mapControls: {
    position: 'absolute',
    pointerEvents: 'box-none',
    alignItems: 'flex-end',
  },
  busCountBadge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    marginBottom: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  busCountText: {
    fontSize: 14,
    fontWeight: '600',
  },
  routeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  routeLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  routeName: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  routeButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  routeStatusRow: {
    marginTop: 2,
  },
  routeStatusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  routeButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  controlButtons: {
    gap: 12,
  },
  controlButton: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
  },
  controlButtonText: {
    fontSize: 20,
  },
  demoBanner: {
    position: 'absolute',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  demoBannerText: {
    color: '#fff',
    fontWeight: '700',
  },
});
