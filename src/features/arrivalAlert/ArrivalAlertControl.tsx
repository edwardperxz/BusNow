import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getTheme } from '../../styles/colors';
import { useSettings } from '../../context/SettingsContext';
import { showAlert } from '../../services/appAlert';
import { requestNotificationPermission, scheduleLocalNotification } from '../../services/notificationService';
import { ARRIVAL_ALERT_MINUTES, decideArrivalAlert } from './arrivalAlert';

interface Options {
  /** Ver `arrivalAlertKey`: qué se está mirando. null o un cambio cancela el aviso. */
  targetKey: string | null;
  /**
   * false mientras no hay un bus fiable (sin señal, desaparecido un instante de la lista): el aviso
   * sigue activo pero no se programa hasta que vuelva el dato.
   */
  reliable: boolean;
  eta: { durationSeconds: number; anchorMs: number } | null;
  routeName: string;
}

/**
 * Aviso local "tu bus está cerca". Vive en la pantalla que muestra el ETA: si se cierra o cambia de
 * ruta/parada, el aviso se cancela. No hay push remoto, así que solo funciona con la app abierta.
 */
export function useArrivalAlert({ targetKey, reliable, eta, routeName }: Options) {
  const { t } = useSettings();
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const [firedKey, setFiredKey] = useState<string | null>(null);
  const [inAppOnly, setInAppOnly] = useState(false);

  const armed = Boolean(targetKey) && armedKey === targetKey;
  const durationSeconds = reliable ? eta?.durationSeconds : undefined;
  const anchorMs = reliable ? eta?.anchorMs : undefined;

  useEffect(() => {
    setArmedKey((current) => (current === targetKey ? current : null));
    setFiredKey((current) => (current === targetKey ? current : null));
  }, [targetKey]);

  useEffect(() => {
    if (!armed || durationSeconds === undefined || anchorMs === undefined) {
      return;
    }

    const fire = () => {
      setArmedKey(null);
      setFiredKey(targetKey);
      const title = t('arrivalAlert.notificationTitle');
      const body = t('arrivalAlert.notificationBody')
        .replace('{route}', routeName)
        .replace('{minutes}', String(ARRIVAL_ALERT_MINUTES));
      // Sin notificaciones (web o permiso denegado) el aviso se da dentro de la app.
      void scheduleLocalNotification(title, body)
        .catch(() => null)
        .then((id) => {
          if (!id) showAlert(title, body);
        });
    };

    const decision = decideArrivalAlert({ durationSeconds, anchorMs }, Date.now());
    if (decision.action === 'fire') {
      fire();
      return;
    }
    if (decision.action === 'wait') {
      const timer = setTimeout(fire, decision.delayMs);
      return () => clearTimeout(timer);
    }
  }, [armed, durationSeconds, anchorMs, targetKey, routeName, t]);

  const toggle = useCallback(async () => {
    if (!targetKey) return;
    if (armed) {
      setArmedKey(null);
      return;
    }
    setFiredKey(null);
    setArmedKey(targetKey);
    const permission = await requestNotificationPermission().catch(() => 'denied' as const);
    setInAppOnly(permission !== 'granted' && Platform.OS !== 'web');
  }, [armed, targetKey]);

  // "Cerca" se evalúa con el último ETA recibido; no hace falta un reloj propio.
  const alreadyClose =
    durationSeconds !== undefined &&
    anchorMs !== undefined &&
    decideArrivalAlert({ durationSeconds, anchorMs }, Date.now()).action !== 'wait';

  return {
    available: Boolean(targetKey && reliable && eta),
    armed,
    fired: Boolean(targetKey) && firedKey === targetKey,
    alreadyClose,
    inAppOnly,
    toggle,
  };
}

interface ControlProps {
  colors: ReturnType<typeof getTheme>;
  alert: ReturnType<typeof useArrivalAlert>;
}

export default function ArrivalAlertControl({ colors, alert }: ControlProps) {
  const { t } = useSettings();
  const minutes = String(ARRIVAL_ALERT_MINUTES);

  if (!alert.available && !alert.armed) {
    return null;
  }

  if (!alert.armed && (alert.fired || alert.alreadyClose)) {
    return (
      <Text style={[styles.note, styles.standalone, { color: colors.gray600 }]}>
        {alert.fired ? t('arrivalAlert.fired') : t('arrivalAlert.alreadyClose').replace('{minutes}', minutes)}
      </Text>
    );
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[
          styles.button,
          { borderColor: colors.primary },
          alert.armed && { backgroundColor: colors.primary },
        ]}
        onPress={() => void alert.toggle()}
        accessibilityRole="button"
        accessibilityState={{ selected: alert.armed }}
      >
        <Ionicons
          name={alert.armed ? 'notifications' : 'notifications-outline'}
          size={16}
          color={alert.armed ? colors.onPrimary : colors.primaryText}
        />
        <Text style={[styles.buttonText, { color: alert.armed ? colors.onPrimary : colors.primaryText }]}>
          {alert.armed ? t('arrivalAlert.cancel') : t('arrivalAlert.arm').replace('{minutes}', minutes)}
        </Text>
      </TouchableOpacity>
      <Text style={[styles.note, { color: colors.gray500 }]}>
        {alert.armed && alert.inAppOnly ? t('arrivalAlert.inAppOnly') : t('arrivalAlert.openAppNote')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'stretch' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
  note: { fontSize: 11, fontWeight: '500', textAlign: 'center' },
  standalone: { marginTop: 8 },
});
