import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../hooks/useAppTheme';
import { spacing, type } from '../../styles/tokens';
import Button from './Button';

interface EmptyStateProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'brand' | 'error';
}

export default function EmptyState({ icon, title, description, actionLabel, onAction, tone = 'brand' }: EmptyStateProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.container}>
      <View style={[styles.badge, { backgroundColor: tone === 'error' ? colors.errorSoft : colors.primarySoft }]}>
        <Ionicons name={icon} size={34} color={tone === 'error' ? colors.error : colors.primaryText} />
      </View>
      <Text style={[type.heading, styles.text, { color: colors.text }]}>{title}</Text>
      {description ? <Text style={[type.body, styles.text, styles.description, { color: colors.textMuted }]}>{description}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={styles.action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  badge: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  text: { textAlign: 'center' },
  description: { maxWidth: 320 },
  action: { marginTop: spacing.sm, minWidth: 180 },
});
