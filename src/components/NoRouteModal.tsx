import React from 'react';
import { Modal, View, Text, StyleSheet } from 'react-native';
import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { CommonStyles } from '../styles/colors';
import { Ionicons } from '@expo/vector-icons';
import Button from './ui/Button';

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
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <View style={[styles.card, { backgroundColor: colors.white }]}>
          <View style={[styles.iconContainer, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="warning-outline" size={30} color={colors.accentText} />
          </View>

          <Text style={[styles.title, { color: colors.gray900 }]}>
            {t('map.noRouteTitle')}
          </Text>

          <Text style={[styles.message, { color: colors.gray600 }]} numberOfLines={3}>
            {t('map.noRouteMessage')}
          </Text>

          <Button label={t('map.noRouteOk')} onPress={onDismiss} style={styles.button} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  card: { borderRadius: 24, padding: 24, width: '100%', maxWidth: 340, alignItems: 'center', ...CommonStyles.cardShadow },
  iconContainer: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { ...CommonStyles.typography.h3, textAlign: 'center', marginBottom: 8 },
  message: { ...CommonStyles.typography.body, textAlign: 'center', marginBottom: 20 },
  button: { alignSelf: 'stretch' },
});
