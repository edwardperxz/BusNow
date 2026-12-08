import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import { PANEL_BORDER_RADIUS } from '../theme/mapOverlayStyles';
import EmptyState from './ui/EmptyState';

interface GuestTrialBannerProps {
  remaining: number;
  limit: number;
  onPressCreateAccount?: () => void;
  compact?: boolean;
}

/**
 * Banner compacto que muestra cuántos usos de prueba le quedan al invitado.
 * Cuando no quedan usos, muestra un mensaje de bloqueo con enlace a crear cuenta.
 * Se usa dentro de la tarjeta de viaje del mapa, ETAPanel y otras superficies con mapa/ETA.
 */
export default function GuestTrialBanner({
  remaining,
  limit,
  onPressCreateAccount,
  compact = false,
}: GuestTrialBannerProps) {
  const { colors } = useAppTheme();
  const { t } = useSettings();
  const exhausted = remaining <= 0;

  if (compact && exhausted) {
    // Versión compacta: solo el texto de bloqueo, sin botón.
    return (
      <View style={[styles.container, styles.exhaustedCompact, { backgroundColor: `${colors.error}0A` }]}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.error} />
        <Text style={[styles.exhaustedTextCompact, { color: colors.error }]} numberOfLines={1}>
          {t('auth.guestTrialExhaustedShort')}
        </Text>
      </View>
    );
  }

  if (compact && !exhausted) {
    return (
      <View style={[styles.container, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name="flash-outline" size={14} color={colors.accent} />
        <Text style={[styles.remainingTextCompact, { color: colors.gray700 }]} numberOfLines={1}>
          {remaining} {t('auth.guestTrialRemainingSuffix')}
        </Text>
      </View>
    );
  }

  // Versión extendida (pantalla completa de bloqueo).
  if (exhausted) {
    return (
      <View style={[styles.gateContainer, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="lock-closed"
          title={t('auth.guestLockedTitle')}
          description={t('auth.guestLockedBody').replace('{limit}', String(limit))}
          actionLabel={onPressCreateAccount ? t('auth.guestLockedCreateAccount') : undefined}
          onAction={onPressCreateAccount}
        />
      </View>
    );
  }

  // Versión extendida cuando aún quedan usos: badge informativo.
  return (
    <View style={[styles.container, { backgroundColor: colors.accentSoft }]}>
      <Ionicons name="flash" size={18} color={colors.accent} />
      <Text style={[styles.remainingText, { color: colors.gray700 }]}>
        {remaining}/{limit} — {t('auth.guestTrialRemainingSuffix')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: PANEL_BORDER_RADIUS,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  remainingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  remainingTextCompact: {
    fontSize: 12,
    fontWeight: '500',
  },
  exhaustedTextCompact: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  exhaustedCompact: {
    gap: 6,
  },
  gateContainer: { flex: 1, justifyContent: 'center' },
});
