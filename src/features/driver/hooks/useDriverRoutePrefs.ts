import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { listTransportRoutes } from '../../../services/supabaseTransport';
import type { TransportRoute, RouteSearchResult } from '../../../services/supabaseTransport';
import { translate } from '../../../services/i18n';

const SUPPORT_EMAIL = 'gamersocc25tt@gmail.com';

interface DriverRoutePrefs {
  /** Todas las rutas disponibles en el catálogo de Supabase (con sus paradas) */
  availableRoutes: RouteSearchResult[];
  /** Abrir cliente de correo para solicitar una ruta */
  requestRoute: (route: TransportRoute, action: 'add' | 'remove') => void;
  /** Abrir cliente de correo para solicitar múltiples rutas */
  requestRoutesGeneral: () => void;
  /** Si se están cargando las rutas del catálogo */
  loading: boolean;
}

function buildMailto(
  busNumber: string | undefined,
  uid: string,
  action: 'add' | 'remove',
  routeName: string,
): string {
  const busLabel = busNumber ? `Bus ${busNumber}` : translate('system.noBus');
  const actionText = action === 'add'
    ? translate('system.mailAdd', { route: routeName })
    : translate('system.mailRemove', { route: routeName });

  const body = [
    translate('system.mailGreeting'),
    translate('system.mailVehicle', { bus: busLabel }),
    `UID: ${uid}`,
    '',
    actionText,
    '',
    translate('system.mailClosing'),
    translate('system.mailThanks'),
  ].join('\n');

  const subject = action === 'add' ? translate('system.mailSubjectAdd') : translate('system.mailSubjectRemove');

  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildGeneralMailto(
  busNumber: string | undefined,
  uid: string,
): string {
  const busLabel = busNumber ? `Bus ${busNumber}` : translate('system.noBus');

  const body = [
    translate('system.mailGreeting'),
    translate('system.mailVehicle', { bus: busLabel }),
    `UID: ${uid}`,
    '',
    translate('system.mailGeneral'),
    '',
    translate('system.mailPlaceholder'),
    '',
    translate('system.mailClosing'),
    translate('system.mailThanks'),
  ].join('\n');

  const subject = translate('system.mailSubjectGeneral');

  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function useDriverRoutePrefs(uid?: string, busNumber?: string): DriverRoutePrefs {
  const [availableRoutes, setAvailableRoutes] = useState<RouteSearchResult[]>([]);
  const [loading, setLoading] = useState(true);

  // Cargar catálogo de rutas
  useEffect(() => {
    if (!uid) return;

    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const results = await listTransportRoutes();
        if (!cancelled) {
          setAvailableRoutes(results);
        }
      } catch (error) {
        console.error('[useDriverRoutePrefs] Error cargando catálogo:', error);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Solicitar una ruta específica por correo
  const requestRoute = useCallback(
    (route: TransportRoute, action: 'add' | 'remove') => {
      if (!uid) return;
      void Linking.openURL(buildMailto(busNumber, uid, action, route.name));
    },
    [uid, busNumber],
  );

  // Solicitar rutas en general por correo
  const requestRoutesGeneral = useCallback(() => {
    if (!uid) return;
    void Linking.openURL(buildGeneralMailto(busNumber, uid));
  }, [uid, busNumber]);

  return {
    availableRoutes,
    requestRoute,
    requestRoutesGeneral,
    loading,
  };
}
