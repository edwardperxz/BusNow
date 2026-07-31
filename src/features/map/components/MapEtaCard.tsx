import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';

interface ETAData {
  durationText: string;
  distanceText: string;
}

interface MapEtaCardProps {
  colors: ReturnType<typeof getTheme>;
  selectedBusId: string | null;
  hasStopLocation: boolean;
  etaLoading: boolean;
  etaError: string | null;
  eta: ETAData | null;
  lastUpdatedAt: number | null;
  isStale: boolean;
  usageMessage?: string | null;
}

function formatAgeLabel(msAgo: number, language: 'en' | 'es') {
  if (msAgo < 45_000) {
    return language === 'es' ? 'Hace menos de 1 min' : 'Less than 1 min ago';
  }

  const minutes = Math.floor(msAgo / 60_000);
  if (minutes < 60) {
    return language === 'es' ? `Hace ${minutes} min` : `${minutes} min ago`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (language === 'es') {
    return remainingMinutes > 0 ? `Hace ${hours} h ${remainingMinutes} min` : `Hace ${hours} h`;
  }

  return remainingMinutes > 0 ? `${hours} h ${remainingMinutes} min ago` : `${hours} h ago`;
}

export default function MapEtaCard({
  colors,
  selectedBusId,
  hasStopLocation,
  etaLoading,
  etaError,
  eta,
  lastUpdatedAt,
  isStale,
  usageMessage,
}: MapEtaCardProps) {
  const { t, language } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, isSmallPhone, isTablet, isDesktop } = useResponsiveLayout();
  const [now, setNow] = useState(Date.now());

  const horizontalInset = isDesktop ? 24 : isTablet ? 20 : isSmallPhone ? 10 : 16;
  const bottomInset = Math.max(horizontalInset, insets.bottom + 8);
  const maxCardWidth = isDesktop ? 460 : isTablet ? 520 : undefined;
  const calculatedWidth = maxCardWidth ? Math.min(width - horizontalInset * 2, maxCardWidth) : width - horizontalInset * 2;
  const cardLeft = (width - calculatedWidth) / 2;
  const etaTitleSize = isDesktop ? 18 : isSmallPhone ? 15 : 16;
  const busLabelSize = isSmallPhone ? 12 : 13;
  const etaMainSize = isDesktop ? 20 : isSmallPhone ? 16 : 18;
  const etaMetaSize = isDesktop ? 13 : 12;
  const paddingHorizontal = isDesktop ? 20 : isSmallPhone ? 12 : 16;
  const paddingVertical = isDesktop ? 14 : isSmallPhone ? 10 : 12;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const freshnessLabel = useMemo(() => {
    if (!lastUpdatedAt) {
      return null;
    }

    return formatAgeLabel(Math.max(0, now - lastUpdatedAt), language);
  }, [lastUpdatedAt, now, language]);

  if (!selectedBusId || !hasStopLocation) {
    return null;
  }

  return (
    <View
      style={[
        styles.etaCard,
        {
          backgroundColor: colors.white,
          left: cardLeft,
          width: calculatedWidth,
          bottom: bottomInset,
          paddingHorizontal,
          paddingVertical,
          borderColor: `${colors.primary}22`,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: `${colors.primary}14` }]}> 
          <Text style={[styles.badgeText, { color: colors.primary }]}>{t('map.etaTitle')}</Text>
        </View>
        <Text style={{ color: colors.gray600, fontSize: busLabelSize }}>
          {t('map.busLabel')} {selectedBusId}
        </Text>
      </View>

      {etaLoading ? (
        <Text style={[styles.stateText, { color: colors.gray700 }]}>{t('map.calculating')}</Text>
      ) : etaError ? (
        <View style={styles.errorBox}>
          <Text style={{ color: '#D32F2F' }}>
            {t('common.error')}: {etaError}
          </Text>
          {usageMessage ? (
            <Text style={[styles.usageHint, { color: colors.primary }]}>{t('map.limitReachedHint')}</Text>
          ) : null}
        </View>
      ) : eta ? (
        <View style={styles.etaBody}>
          <Text style={[styles.etaMain, { color: colors.gray900, fontSize: etaMainSize }]}>
            {eta.durationText} · {eta.distanceText}
          </Text>
          <Text style={[styles.etaMeta, { color: isStale ? '#B26A00' : colors.gray600, fontSize: etaMetaSize }]}>
            {isStale ? t('map.etaStale') : t('map.etaUpdated')}: {freshnessLabel ?? t('map.calculating')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  etaCard: {
    position: 'absolute',
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  etaMain: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 10,
  },
  etaBody: {
    marginTop: 2,
  },
  etaMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  stateText: {
    marginTop: 8,
    fontWeight: '600',
  },
  errorBox: {
    marginTop: 8,
  },
  usageHint: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
  },
});
