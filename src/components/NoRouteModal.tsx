import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { CommonStyles } from '../styles/colors';

interface NoRouteModalProps {
  visible: boolean;
  onDismiss: () => void;
}

export default function NoRouteModal({ visible, onDismiss }: NoRouteModalProps) {
  const { colors } = useAppTheme();
  const { t } = useSettings();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.white }]}>
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>⚠️</Text>
          </View>

          <Text style={[styles.title, { color: colors.gray900 }]}>
            {t('map.noRouteTitle')}
          </Text>

          <Text style={[styles.message, { color: colors.gray600 }]} numberOfLines={3}>
            {t('map.noRouteMessage')}
          </Text>

          <TouchableOpacity
            style={[styles.button, { backgroundColor: colors.primary }]}
            onPress={onDismiss}
            activeOpacity={0.85}
          >
            <Text style={styles.buttonText}>{t('map.noRouteOk')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    borderRadius: 18,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    ...CommonStyles.cardShadow,
  },
  iconContainer: {
    marginBottom: 12,
  },
  icon: {
    fontSize: 36,
  },
  title: {
    ...CommonStyles.typography.h3,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    ...CommonStyles.typography.body,
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 32,
    alignItems: 'center',
    minWidth: 120,
  },
  buttonText: {
    ...CommonStyles.primaryButtonText,
    fontSize: 16,
  },
});
