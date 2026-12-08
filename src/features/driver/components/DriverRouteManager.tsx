import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme } from '../../../styles/colors';
import { useSettings } from '../../../context/SettingsContext';
import { useDriverRoutePrefs } from '../hooks/useDriverRoutePrefs';
import { useAuth } from '../../../context/AuthContext';
import type { RouteSearchResult, TransportRouteStop } from '../../../services/supabaseTransport';

interface DriverRouteManagerProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Devuelve los extremos legibles de la ruta: primera → última parada (ordenadas por stopOrder).
 * Muchas rutas no terminan en terminales, así que las paradas mandan; los nombres de terminal
 * quedan solo como respaldo.
 */
function getRouteEndpoints(item: RouteSearchResult): string | null {
  const { route, routeStops } = item;
  const ordered = [...(routeStops ?? [])].sort(
    (a: TransportRouteStop, b: TransportRouteStop) => a.stopOrder - b.stopOrder,
  );
  const first = ordered[0]?.stop.name ?? route.originTerminalName;
  const last = ordered[ordered.length - 1]?.stop.name ?? route.destinationTerminalName;

  if (!first && !last) return null;
  return `${first || '—'} → ${last || '—'}`;
}

function RouteRow({
  item,
  onRequest,
  colors,
}: {
  item: RouteSearchResult;
  onRequest: () => void;
  colors: ReturnType<typeof getTheme>;
}) {
  const endpoints = getRouteEndpoints(item);
  return (
    <View style={[styles.routeRow, { backgroundColor: colors.white }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.routeRowName, { color: colors.gray900 }]}>
          {item.route.name}
        </Text>
        {endpoints ? (
          <Text style={[styles.routeRowMeta, { color: colors.gray500 }]}>
            {endpoints}
          </Text>
        ) : null}
      </View>
      <TouchableOpacity
        onPress={onRequest}
        style={[styles.requestButton, { backgroundColor: colors.primary }]}
        activeOpacity={0.7}
      >
        <Text style={styles.requestButtonText}>Solicitar</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function DriverRouteManager({ visible, onClose }: DriverRouteManagerProps) {
  const { theme, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { profile } = useAuth();
  const { availableRoutes, requestRoute, requestRoutesGeneral, loading } =
    useDriverRoutePrefs(profile?.uid, profile?.busNumber);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.gray100 }]}>
          {/* Header */}
          <View style={[styles.header, { backgroundColor: colors.white }]}>
            <Text style={[styles.headerTitle, { color: colors.gray900 }]}>
              {t('driver.manageRoutesTitle')}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
            >
              <Ionicons name="close" size={24} color={colors.gray600} />
            </TouchableOpacity>
          </View>

          {/* Info banner */}
          <View style={[styles.banner, { backgroundColor: `${colors.primary}10` }]}>
            <Ionicons
              name="information-circle"
              size={20}
              color={colors.primaryText}
              style={{ marginRight: 8 }}
            />
            <Text style={[styles.bannerText, { color: colors.gray700 }]}>
              {t('driver.manageRoutesInfo')}
            </Text>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            {/* Catálogo de rutas */}
            <Text style={[styles.sectionTitle, { color: colors.gray700 }]}>
              {t('driver.availableRoutes')}
            </Text>

            {loading && (
              <Text style={[styles.emptyText, { color: colors.gray500 }]}>
                {t('common.loading')}
              </Text>
            )}

            {!loading && availableRoutes.length === 0 && (
              <Text style={[styles.emptyText, { color: colors.gray500 }]}>
                {t('driver.noRoutesInCatalog')}
              </Text>
            )}

            {availableRoutes.map((item) => (
              <RouteRow
                key={item.route.id}
                item={item}
                colors={colors}
                onRequest={() => requestRoute(item.route, 'add')}
              />
            ))}

            {/* Solicitar rutas en general */}
            <TouchableOpacity
              style={[styles.emailButton, { borderColor: colors.primary }]}
              onPress={requestRoutesGeneral}
              activeOpacity={0.7}
            >
              <Ionicons
                name="mail-outline"
                size={20}
                color={colors.primaryText}
                style={{ marginRight: 8 }}
              />
              <Text
                style={[styles.emailButtonText, { color: colors.primaryText }]}
              >
                {t('driver.requestRoutesByEmail')}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EDEDED',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    padding: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    margin: 16,
    padding: 12,
    borderRadius: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  emptyText: {
    fontSize: 13,
    fontStyle: 'italic',
    marginBottom: 12,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  routeRowName: {
    fontSize: 15,
    fontWeight: '600',
  },
  routeRowMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  requestButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  requestButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 12,
  },
  emailButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 16,
  },
  emailButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
