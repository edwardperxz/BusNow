import React, { useState } from 'react';
import { Modal, Platform, View, StyleSheet } from 'react-native';

import { usePreferenceMode } from '../hooks/usePreferenceMode';
import ETAPanel from '../features/map/components/ETAPanel';
import MapSection from './MapSection';
import { DEMO_START } from '../demo/embed';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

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
export default function MapScreenShared() {
  const { preferenceMode } = usePreferenceMode();
  const [mapModalVisible, setMapModalVisible] = useState(DEMO_START === 'search' || DEMO_START === 'trip');
  const { isDesktop } = useResponsiveLayout();

  // Escritorio web: la pantalla es horizontal y sobra sitio para el mapa con el buscador y el viaje
  // en una columna lateral. El panel de ETA a pantalla completa es un formato de teléfono.
  if (preferenceMode === 'map_only' || (Platform.OS === 'web' && isDesktop)) {
    return <MapSection />;
  }

  // 'eta_only' y 'both' comparten el panel de ETA como pantalla principal. La diferencia es que en
  // 'both' se muestra un botón persistente "Ver mapa"; en 'eta_only' el mapa solo se abre como
  // respaldo cuando no hay transporte cerca. En ambos casos el mapa completo se abre en un modal.
  return (
    <View style={styles.container}>
      <ETAPanel
        onOpenMap={() => setMapModalVisible(true)}
        showExpandButton={preferenceMode === 'both'}
      />

      <Modal
        visible={mapModalVisible}
        animationType="slide"
        onRequestClose={() => setMapModalVisible(false)}
        presentationStyle="fullScreen"
      >
        <MapSection onClose={() => setMapModalVisible(false)} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
