import React from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSettings } from '../../context/SettingsContext';
import { elevation, spacing } from '../../styles/tokens';
import IconButton from '../ui/IconButton';

/** Botón de menú flotante para las pantallas sin cabecera propia (el mapa). */
export default function HamburgerButton({ onPress }: { onPress: () => void }) {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const insets = useSafeAreaInsets();

  return (
    <IconButton
      icon="menu"
      label={t('common.openMenu')}
      onPress={onPress}
      color={colors.onHeader}
      backgroundColor={colors.header}
      size={24}
      style={[styles.button, elevation.raised, { top: insets.top + spacing.sm, left: insets.left + spacing.md }]}
    />
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', zIndex: 1000 },
});
