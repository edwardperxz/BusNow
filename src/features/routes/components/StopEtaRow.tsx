import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import SkeletonBlock from '../../../components/ui/SkeletonBlock';
import { SkeletonGroup } from '../../../components/ui/Skeletons';
import { useDynamicETA } from '../../../hooks/useDynamicETA';
import { useGuestUsage } from '../../../hooks/useGuestUsage';
import ArrivalAlertControl, { useArrivalAlert } from '../../arrivalAlert/ArrivalAlertControl';
import { arrivalAlertKey } from '../../arrivalAlert/arrivalAlert';

interface StopEtaRowProps {
  colors: ReturnType<typeof getTheme>;
  /** Bus en tiempo real a partir del cual se calcula el ETA (null si no hay). */
  busId: string | null;
  stopCoordinates: { latitude: number; longitude: number };
  routeId: string;
  routeName: string;
}

/**
 * Muestra el ETA de un bus en vivo hacia la parada seleccionada (parada de abordaje).
 * Solo se calcula cuando hay un bus real; de lo contrario comunica el estado honesto.
 * El ETA usa la función existente `calculateETA` (Firebase) vía useDynamicETA.
 */
export default function StopEtaRow({ colors, busId, stopCoordinates, routeId, routeName }: StopEtaRowProps) {
  const { t } = useSettings();
  const guestUsage = useGuestUsage('eta');

  // Los hooks van antes de cualquier `return`: el cupo puede agotarse con la fila ya montada.
  const { eta, loading, error, busPassed, busFixStale } = useDynamicETA({
    busId: busId ?? '',
    stopLocation: stopCoordinates,
    enabled: Boolean(busId) && !guestUsage.exhausted,
  });
  const arrivalAlert = useArrivalAlert({
    targetKey: busPassed ? null : arrivalAlertKey(routeId, stopCoordinates),
    reliable: Boolean(busId) && !busFixStale,
    eta,
    routeName,
  });

  // Invitado con cupo agotado: no puede calcular ETA.
  if (guestUsage.exhausted) {
    return (
      <View style={[styles.container, { borderTopColor: colors.gray200 }]}>
        <View style={styles.labelRow}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.error} />
          <Text style={[styles.label, { color: colors.error }]}>{t('auth.guestTrialExhaustedShort')}</Text>
        </View>
      </View>
    );
  }

  const noBus = !busId;
  const isLoading = Boolean(busId) && loading && !eta;
  const hasEta = Boolean(eta);
  const isUnavailable = Boolean(busId) && !isLoading && (!eta || Boolean(error));

  const message = (() => {
    if (noBus) return t('routes.arrivalNoBus');
    if (hasEta) return eta?.durationText ?? '';
    if (isUnavailable) return t('routes.arrivalUnavailable');
    return t('routes.arrivalUnavailable');
  })();

  const accent = hasEta ? colors.primaryText : colors.gray500;

  return (
    <View style={[styles.container, { borderTopColor: colors.gray200 }]}>
      <View style={styles.labelRow}>
        <Ionicons name="time-outline" size={14} color={colors.gray500} />
        <Text style={[styles.label, { color: colors.gray600 }]}>{t('routes.arrivalTitle')}</Text>
      </View>

      <View style={styles.valueRow}>
        {isLoading ? (
          <SkeletonGroup label={t('routes.arrivalCalculating')}>
            <SkeletonBlock width={90} height={18} />
          </SkeletonGroup>
        ) : (
          <Text style={[styles.value, { color: accent }]} numberOfLines={1}>
            {message}
          </Text>
        )}
        {hasEta && eta?.distanceText ? (
          <Text style={[styles.distance, { color: colors.gray500 }]} numberOfLines={1}>
            {eta.distanceText}
          </Text>
        ) : null}
      </View>

      <ArrivalAlertControl colors={colors} alert={arrivalAlert} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: CommonStyles.spacing.sm,
    paddingTop: CommonStyles.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  value: {
    fontSize: 16,
    fontWeight: '700',
  },
  distance: {
    fontSize: 12,
    marginLeft: 'auto',
  },
});
