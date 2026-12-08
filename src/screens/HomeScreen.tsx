import React, { useEffect, useRef } from 'react';
import { View, ScrollView, Animated, Pressable, Text, RefreshControl } from 'react-native';
import { CommonStyles } from '../styles/colors';
import { useAppTheme } from '../hooks/useAppTheme';
import { AppNavigation } from '../types/navigation';
import { useSettings } from '../context/SettingsContext';
import AppHeader from '../components/ui/AppHeader';
import { contentWidth } from '../styles/tokens';
import TransitStats from '../features/home/components/TransitStats';
import QuickActions from '../features/home/components/QuickActions';
import TipsCard from '../features/home/components/TipsCard';
import { HomeAction, HomeStat } from '../features/home/types';
import ScreenShell from '../components/layout/ScreenShell';
import HomeSkeleton from '../features/home/components/HomeSkeleton';
import { useHomeOverviewData } from '../features/home/hooks/useHomeOverviewData';

interface HomeScreenProps {
  navigation: AppNavigation;
  onOpenMenu?: () => void;
}

export default function HomeScreen({ navigation, onOpenMenu }: HomeScreenProps) {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const { stats, loading, refreshing, error, refetch } = useHomeOverviewData();
  const contentAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(contentAnim, { toValue: 1, duration: 320, useNativeDriver: true }).start();
  }, [contentAnim]);

  const quickActions: HomeAction[] = [
    {
      id: 'map',
      title: t('home.actionMapTitle'),
      subtitle: t('home.actionMapSubtitle'),
      icon: 'map-outline',
      color: colors.primaryText,
      onPress: () => navigation.navigate('map'),
    },
    {
      id: 'routes',
      title: t('home.actionRoutesTitle'),
      subtitle: t('home.actionRoutesSubtitle'),
      icon: 'bus-outline',
      color: colors.primary,
      onPress: () => navigation.navigate('routes'),
    },
    {
      id: 'driver',
      title: t('home.actionDriverTitle'),
      subtitle: t('home.actionDriverSubtitle'),
      icon: 'speedometer-outline',
      color: colors.primary,
      onPress: () => navigation.navigate('driver'),
    },
  ];

  const header = <AppHeader title={t('home.heroTitle')} subtitle={t('home.heroSubtitle')} onMenu={onOpenMenu} />;
  const column = {
    width: '100%',
    maxWidth: contentWidth.reading,
    alignSelf: 'center',
    padding: CommonStyles.spacing.md,
  } as const;

  if (loading) {
    return (
      <ScreenShell backgroundColor={colors.background} edges={['bottom']}>
        {header}
        <View style={column}>
          <HomeSkeleton colors={colors} />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell backgroundColor={colors.background} edges={['bottom']}>
      {header}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={column}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refetch()} tintColor={colors.primaryText} />}
      >
        <Animated.View
          style={{
            opacity: contentAnim,
            transform: [
              {
                translateY: contentAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [24, 0],
                }),
              },
            ],
          }}
        >
          <TransitStats stats={stats} colors={colors} />
          <QuickActions actions={quickActions} colors={colors} sectionTitle={t('home.nextMove')} />
          <TipsCard colors={colors} title={t('home.tipTitle')} description={t('home.tipDescription')} />
        </Animated.View>
        {error ? (
          <View style={{ marginBottom: CommonStyles.spacing.lg, paddingHorizontal: CommonStyles.spacing.xs }}>
            <View style={{ backgroundColor: `${colors.accent}18`, borderRadius: 16, padding: 12 }}>
              <Text style={{ color: colors.gray700 }}>
                {t('common.error')}: {error instanceof Error ? error.message : String(error)}
              </Text>
              <Pressable
                onPress={() => void refetch()}
                style={{
                  marginTop: 12,
                  alignSelf: 'flex-start',
                  backgroundColor: colors.primary,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                }}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>{t('common.retry')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <View style={{ height: CommonStyles.spacing.xxl }} />
      </ScrollView>
    </ScreenShell>
  );
}