import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../../hooks/useAppTheme';
import {
  AppAlertButton,
  AppAlertRequest,
  registerAlertHandler,
} from '../../services/appAlert';

/**
 * Pinta los diálogos pedidos con `showAlert`.
 *
 * Se monta una sola vez, cerca de la raíz. Mantiene una cola porque dos avisos casi simultáneos
 * (un error de red y una confirmación, por ejemplo) no deben pisarse: el segundo espera a que se
 * cierre el primero en lugar de perderse.
 */
export default function AppAlertHost() {
  const { colors } = useAppTheme();
  const [queue, setQueue] = useState<AppAlertRequest[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => registerAlertHandler((request) => {
    setQueue((prev) => [...prev, request]);
  }), []);

  const closeCurrent = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  const handlePress = useCallback((button: AppAlertButton) => {
    // Cerrar antes de ejecutar: la acción puede navegar o abrir otro diálogo, y en ese caso el
    // nuevo tiene que encontrar la cola ya avanzada.
    closeCurrent();
    button.onPress?.();
  }, [closeCurrent]);

  const handleDismiss = useCallback(() => {
    if (current?.options?.cancelable === false) {
      return;
    }
    const onDismiss = current?.options?.onDismiss;
    closeCurrent();
    onDismiss?.();
  }, [current, closeCurrent]);

  // Con dos botones caben en fila; con tres o más se apilan, que es la única forma de que se lean
  // en una pantalla estrecha (y de que no se pierda ninguno, como pasaba con el límite de 3
  // botones de los diálogos nativos de Android).
  const stacked = (current?.buttons.length ?? 0) > 2;

  const orderedButtons = useMemo(() => {
    if (!current) {
      return [];
    }
    if (!stacked) {
      return current.buttons;
    }
    // Apilados, el "cancelar" va abajo del todo: es la salida, no la primera opción a considerar.
    const cancel = current.buttons.filter((b) => b.style === 'cancel');
    const rest = current.buttons.filter((b) => b.style !== 'cancel');
    return [...rest, ...cancel];
  }, [current, stacked]);

  if (!current) {
    return null;
  }

  const colorForStyle = (style?: AppAlertButton['style']) => {
    if (style === 'destructive') return colors.error;
    if (style === 'cancel') return colors.gray600;
    return colors.primary;
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Imprescindible en Android: sin esto el botón físico de retroceso no cierra el diálogo.
      onRequestClose={handleDismiss}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={handleDismiss} accessibilityRole="button">
        {/* Pressable interno vacío: absorbe el toque para que pulsar dentro del diálogo no lo cierre. */}
        <Pressable style={[styles.card, { backgroundColor: colors.white }]} onPress={() => {}}>
          <Text style={[styles.title, { color: colors.gray900 }]}>{current.title}</Text>
          {current.message ? (
            <Text style={[styles.message, { color: colors.gray600 }]}>{current.message}</Text>
          ) : null}

          <View style={[styles.actions, stacked ? styles.actionsStacked : styles.actionsRow]}>
            {orderedButtons.map((button, index) => (
              <TouchableOpacity
                key={`${button.text}-${index}`}
                style={[
                  styles.button,
                  stacked ? styles.buttonStacked : styles.buttonRow,
                  { borderColor: colors.gray200 },
                ]}
                onPress={() => handlePress(button)}
                accessibilityRole="button"
                accessibilityLabel={button.text}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.buttonText,
                    { color: colorForStyle(button.style) },
                    button.style === 'cancel' ? styles.buttonTextCancel : null,
                  ]}
                  numberOfLines={2}
                >
                  {button.text}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 18,
    paddingTop: 22,
    paddingHorizontal: 22,
    paddingBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  actions: {
    marginTop: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 4,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  buttonRow: {
    flexShrink: 1,
  },
  buttonStacked: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  buttonTextCancel: {
    fontWeight: '600',
  },
});
