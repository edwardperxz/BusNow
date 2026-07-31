import React, { useEffect, useRef } from 'react';
import { View, ScrollView, Animated, Pressable, Text, RefreshControl } from 'react-native';
import { CommonStyles } from '../styles/colors';
import { useAppTheme } from '../hooks/useAppTheme';
import { AppNavigation } from '../types/navigation';
import { useSettings } from '../context/SettingsContext';
import HomeHero from '../features/home/components/HomeHero';
import TransitStats from '../features/home/components/TransitStats';
import QuickActions from '../features/home/components/QuickActions';
import TipsCard from '../features/home/components/TipsCard';
import { HomeAction, HomeStat } from '../features/home/types';
import ScreenShell from '../components/layout/ScreenShell';
import HomeSkeleton from '../features/home/components/HomeSkeleton';
import { useHomeOverviewData } from '../features/home/hooks/useHomeOverviewData';

interface HomeScreenProps {
  navigation: AppNavigation;
}

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const { stats, loading, error, refetch } = useHomeOverviewData();
  const heroAnim = useRef(new Animated.Value(0)).current;
  const contentAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      }),
      Animated.timing(contentAnim, {
        toValue: 1,
        duration: 380,
        useNativeDriver: true,
      }),
    ]).start();
  }, [contentAnim, heroAnim]);

  const quickActions: HomeAction[] = [
    {
      id: 'map',
      title: t('home.actionMapTitle'),
      subtitle: t('home.actionMapSubtitle'),
      icon: '🗺️',
      color: colors.primary,
      onPress: () => navigation.navigate('map'),
    },
    {
      id: 'routes',
      title: t('home.actionRoutesTitle'),
      subtitle: t('home.actionRoutesSubtitle'),
      icon: '🚌',
      color: colors.secondary,
      onPress: () => navigation.navigate('routes'),
    },
    {
      id: 'driver',
      title: t('home.actionDriverTitle'),
      subtitle: t('home.actionDriverSubtitle'),
      icon: '👨‍💼',
      color: colors.accent,
      onPress: () => navigation.navigate('driver'),
    },
  ];

  if (loading) {
    return (
      <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1, paddingHorizontal: CommonStyles.spacing.md, paddingTop: 84 }}>
        <HomeSkeleton colors={colors} />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell backgroundColor={colors.gray100} contentStyle={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: CommonStyles.spacing.md, paddingTop: 84 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refetch()} tintColor={colors.primary} />}
      >
        <Animated.View
          style={{
            opacity: heroAnim,
            transform: [
              {
                translateY: heroAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [18, 0],
                }),
              },
            ],
            marginBottom: CommonStyles.spacing.xl,
          }}
        >
          <HomeHero
            colors={colors}
            title={t('home.heroTitle')}
            subtitle={t('home.heroSubtitle')}
            statusLabel={t('home.heroStatus')}
          />
        </Animated.View>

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
                <Text style={{ color: colors.white, fontWeight: '700' }}>{t('common.retry')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <View style={{ height: CommonStyles.spacing.xxl }} />
      </ScrollView>
    </ScreenShell>
  );
}