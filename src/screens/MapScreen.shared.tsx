import React, { useState } from 'react';
import { Modal, View, StyleSheet } from 'react-native';

import { usePreferenceMode } from '../hooks/usePreferenceMode';
import ETAPanel from '../features/map/components/ETAPanel';
import MapSection from './MapSection';

interface MapScreenSharedProps {
  /** Cuando se provee, el mapa muestra un badge de usos restantes (invitados). */
  guestUsageRemaining?: number;
}

/**
 * Pantalla principal de mapa/ETA. Renderiza según el modo de visualización elegido por el usuario
 * (persistido en AsyncStorage vía `usePreferenceMode`):
 *
 * - 'map_only': mapa interactivo completo a pantalla completa.
 * - 'eta_only': panel de ETA minimalista, sin mapa interactivo (con respaldo para buscar en el mapa).
 * - 'both'    : panel de ETA como principal + mapa completo bajo demanda (modal).
 *
 * El cambio de modo desde Configuración se refleja de inmediato, sin reiniciar la app.
 */
export default function MapScreenShared({ guestUsageRemaining }: MapScreenSharedProps) {
  const { preferenceMode } = usePreferenceMode();
  const [mapModalVisible, setMapModalVisible] = useState(false);

  if (preferenceMode === 'map_only') {
    return <MapSection guestUsageRemaining={guestUsageRemaining} />;
  }

  // 'eta_only' y 'both' comparten el panel de ETA como pantalla principal. La diferencia es que en
  // 'both' se muestra un botón persistente "Ver mapa"; en 'eta_only' el mapa solo se abre como
  // respaldo cuando no hay transporte cerca. En ambos casos el mapa completo se abre en un modal.
  return (
    <View style={styles.container}>
      <ETAPanel
        onOpenMap={() => setMapModalVisible(true)}
        showExpandButton={preferenceMode === 'both'}
        guestUsageRemaining={guestUsageRemaining}
      />

      <Modal
        visible={mapModalVisible}
        animationType="slide"
        onRequestClose={() => setMapModalVisible(false)}
        presentationStyle="fullScreen"
      >
        <MapSection onClose={() => setMapModalVisible(false)} guestUsageRemaining={guestUsageRemaining} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
