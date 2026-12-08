import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';

interface RoutesListStateProps {
  colors: ReturnType<typeof getTheme>;
  loading: boolean;
  isEmpty: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export default function RoutesListState({ colors, loading, isEmpty, error, onRetry }: RoutesListStateProps) {
  const { t } = useSettings();

  if (loading) {
    return <ActivityIndicator size="large" color={colors.primaryText} style={{ marginTop: 32 }} />;
  }

  if (error) {
    return (
      <View style={{ marginTop: 32, alignItems: 'center', gap: 12 }}>
        <Text style={{ color: '#B3261E', textAlign: 'center' }}>
          {t('common.error')}: {error}
        </Text>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            style={{
              backgroundColor: colors.primary,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 999,
            }}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>{t('common.retry')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (isEmpty) {
    return (
      <View style={{ marginTop: 40, alignItems: 'center', gap: 10, paddingHorizontal: 24 }}>
        <Ionicons name="bus-outline" size={40} color={colors.gray400} />
        <Text style={{ color: colors.gray700, textAlign: 'center', fontSize: 16, fontWeight: '600' }}>
          {t('routes.noRoutes')}
        </Text>
        <Text style={{ color: colors.gray500, textAlign: 'center', fontSize: 13 }}>
          {t('routes.noRoutesHint')}
        </Text>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            style={{
              backgroundColor: colors.primary,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 999,
              marginTop: 4,
            }}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>{t('common.retry')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return null;
}
