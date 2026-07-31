import React from 'react';
import { Text, View } from 'react-native';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { RouteItem } from '../types';

interface RoutesSummaryCardProps {
  colors: ReturnType<typeof getTheme>;
  routes: RouteItem[];
}

export default function RoutesSummaryCard({ colors, routes }: RoutesSummaryCardProps) {
  const { t } = useSettings();

  return (
    <View
      style={{
        backgroundColor: colors.white,
        padding: 18,
        borderRadius: 20,
        marginTop: 92,
        marginBottom: CommonStyles.spacing.lg,
        borderWidth: 1,
        borderColor: `${colors.primary}18`,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 2,
      }}
    >
      <Text
        style={{
          ...CommonStyles.typography.h3,
          color: colors.gray800,
          marginBottom: CommonStyles.spacing.sm,
        }}
      >
        {t('routes.summaryTitle')}
      </Text>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ ...CommonStyles.typography.h2, color: colors.primary }}>{routes.length}</Text>
          <Text style={{ ...CommonStyles.typography.small, color: colors.gray500 }}>{t('routes.totalRoutes')}</Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ ...CommonStyles.typography.h2, color: colors.secondary }}>
            {routes.reduce((acc, route) => acc + route.activeBuses, 0)}
          </Text>
          <Text style={{ ...CommonStyles.typography.small, color: colors.gray500 }}>{t('routes.activeBuses')}</Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={{ ...CommonStyles.typography.h2, color: colors.accent }}>
            {routes.filter((r) => r.status === 'active').length}
          </Text>
          <Text style={{ ...CommonStyles.typography.small, color: colors.gray500 }}>{t('routes.operational')}</Text>
        </View>
      </View>
    </View>
  );
}
