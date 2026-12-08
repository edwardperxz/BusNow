import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { RouteItem } from '../types';
import { getRouteStatusColor } from '../utils/status';
import { useSettings } from '../../../context/SettingsContext';

interface RouteDetailHeaderProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  onBack?: () => void;
  origin?: string;
  destination?: string;
  status?: RouteItem['status'];
}

export default function RouteDetailHeader({
  colors,
  title,
  onBack,
  origin,
  destination,
  status,
}: RouteDetailHeaderProps) {
  const { t } = useSettings();

  const statusColor = status ? getRouteStatusColor(status, colors) : null;
  const statusText =
    status === 'active'
      ? t('routes.statusActive')
      : status === 'limited'
        ? t('routes.statusLimited')
        : status === 'maintenance'
          ? t('routes.statusMaintenance')
          : null;

  return (
    <View style={[styles.header, { backgroundColor: colors.white, borderBottomColor: colors.gray200 }]}>
      <View style={styles.headerTopRow}>
        <TouchableOpacity
          onPress={onBack}
          style={[styles.backButton, { backgroundColor: colors.gray100 }]}
          accessibilityRole="button"
          accessibilityLabel={t('routes.backToRoutes')}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={20} color={colors.gray800} />
        </TouchableOpacity>

        <Text style={[styles.routeTitle, { color: colors.gray800 }]} numberOfLines={1}>
          {title}
        </Text>

        {statusText && statusColor ? (
          <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20`, borderColor: statusColor }]}>
            <Text style={[styles.statusText, { color: statusColor }]} numberOfLines={1}>
              {statusText}
            </Text>
          </View>
        ) : (
          // Placeholder para mantener el título centrado cuando no hay badge de estado.
          <View style={styles.statusPlaceholder} />
        )}
      </View>

      {origin || destination ? (
        <View style={[styles.routeLine, { backgroundColor: colors.gray100 }]}>
          <View style={styles.routePoint}>
            <Ionicons name="ellipse" size={9} color={colors.primaryText} />
            <Text style={[styles.stopName, { color: colors.gray700 }]} numberOfLines={1}>
              {origin || t('routes.stopOrigin')}
            </Text>
          </View>

          <Ionicons name="arrow-forward" size={14} color={colors.gray400} style={styles.arrow} />

          <View style={styles.routePoint}>
            <Ionicons name="location" size={11} color={colors.error} />
            <Text style={[styles.stopName, { color: colors.gray700 }]} numberOfLines={1}>
              {destination || t('routes.stopDestination')}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingTop: CommonStyles.spacing.sm,
    paddingBottom: CommonStyles.spacing.md,
    borderBottomWidth: 1,
    // Se asegura de quedar por encima del mapa y proyectar una sombra sutil de separación.
    zIndex: 2,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: CommonStyles.spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    paddingHorizontal: CommonStyles.spacing.sm,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: 96,
  },
  statusPlaceholder: {
    width: 40,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  routeTitle: {
    ...CommonStyles.typography.h3,
    flex: 1,
    textAlign: 'center',
    marginHorizontal: CommonStyles.spacing.sm,
  },
  routeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: CommonStyles.spacing.sm,
    paddingVertical: 8,
    borderRadius: 10,
  },
  routePoint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopName: {
    fontSize: 13,
    flexShrink: 1,
    marginLeft: 6,
  },
  arrow: {
    marginHorizontal: 8,
  },
});
