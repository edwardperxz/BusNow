import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useAppTheme } from '../hooks/useAppTheme';
import { useSettings } from '../context/SettingsContext';
import {
  PANEL_BORDER_RADIUS,
  CARD_BORDER_RADIUS,
  FLOAT_SHADOW,
} from '../theme/mapOverlayStyles';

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
      <View style={[styles.container, { backgroundColor: `${colors.accent}0A` }]}>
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
      <View style={[styles.gateContainer, { backgroundColor: colors.gray100 }]}>
        <View style={[styles.gateIcon, { backgroundColor: `${colors.error}12` }]}>
          <Ionicons name="lock-closed" size={40} color={colors.error} />
        </View>
        <Text style={[styles.gateTitle, { color: colors.gray800 }]}>
          {t('auth.guestLockedTitle')}
        </Text>
        <Text style={[styles.gateBody, { color: colors.gray600 }]}>
          {t('auth.guestLockedBody').replace('{limit}', String(limit))}
        </Text>

        {onPressCreateAccount ? (
          <TouchableOpacity
            style={[styles.gatePrimaryButton, { backgroundColor: colors.primary }]}
            onPress={onPressCreateAccount}
            activeOpacity={0.85}
          >
            <Text style={styles.gatePrimaryButtonText}>
              {t('auth.guestLockedCreateAccount')}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // Versión extendida cuando aún quedan usos: badge informativo.
  return (
    <View style={[styles.container, { backgroundColor: `${colors.accent}10` }]}>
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
  gateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  gateIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  gateTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,
  },
  gateBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  gatePrimaryButton: {
    borderRadius: CARD_BORDER_RADIUS,
    paddingVertical: 16,
    paddingHorizontal: 32,
    alignItems: 'center',
    width: '100%',
    maxWidth: 320,
    ...FLOAT_SHADOW,
  },
  gatePrimaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
