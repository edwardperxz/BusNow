import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppHeader from '../components/ui/AppHeader';
import EmptyState from '../components/ui/EmptyState';
import { useSettings } from '../context/SettingsContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useLoad } from '../features/support/useLoad';
import { getNotices } from '../services/supportService';
import { contentWidth, radius, spacing, type } from '../styles/tokens';
import { AppNavigation } from '../types/navigation';

export default function NoticesScreen({ navigation }: { navigation: AppNavigation }) {
  const { t, language } = useSettings();
  const { colors } = useAppTheme();
  const { data, failed, reload } = useLoad(getNotices);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <AppHeader
        title={t('notices.title')}
        onBack={() => (navigation.goBack ? navigation.goBack() : navigation.navigate('settings'))}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            tone="error"
            title={t('notices.error')}
            actionLabel={t('common.retry')}
            onAction={() => void reload()}
          />
        ) : data === null ? (
          <ActivityIndicator color={colors.primaryText} />
        ) : data.length === 0 ? (
          <EmptyState icon="megaphone-outline" title={t('notices.empty')} />
        ) : (
          data.map((notice) => (
            <View key={notice.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[type.heading, { color: colors.text }]}>{notice.title}</Text>
              <Text style={[type.body, { color: colors.text }]}>{notice.body}</Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {notice.createdAt ? new Date(notice.createdAt).toLocaleDateString(language) : ''}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, width: '100%', maxWidth: contentWidth.reading, alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
});
