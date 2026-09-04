import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
  /** Reintentos ya consumidos. A partir del segundo dejamos de ofrecer el botón. */
  retries: number;
}

/**
 * Barrera de error de toda la app.
 *
 * Sin ella, cualquier excepción de JavaScript durante un render deja el árbol de React desmontado:
 * en desarrollo sale la pantalla roja, pero en una build de release la app se queda en negro o se
 * cierra de golpe, sin un solo mensaje para el usuario ni rastro de qué falló. Con la barrera, el
 * peor caso pasa a ser una pantalla con el motivo y un botón para volver a intentarlo.
 *
 * Va deliberadamente sin tema ni traducciones: tiene que poder pintarse aunque lo que haya fallado
 * sean precisamente los proveedores de ajustes o de idioma, así que no depende de ningún contexto.
 */
export default class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, retries: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Deja el fallo en el log nativo (adb logcat / Xcode), que es donde se puede leer en un
    // dispositivo real con una build instalada.
    console.error('[BusNow] Error no controlado en la interfaz:', error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState((prev) => ({ error: null, retries: prev.retries + 1 }));
  };

  render() {
    const { error, retries } = this.state;
    if (!error) {
      return this.props.children;
    }

    // Reintentar vuelve a montar exactamente el mismo árbol: si la causa persiste, el usuario
    // alterna entre esta pantalla y el mismo fallo indefinidamente. Tras dos intentos dejamos de
    // ofrecer el botón y decimos lo único que puede funcionar.
    const canRetry = retries < 2;

    return (
      <View style={styles.container}>
        <Text style={styles.title}>Algo salió mal</Text>
        <Text style={styles.message}>
          {canRetry
            ? 'La pantalla no se pudo mostrar. Puedes reintentar; si vuelve a ocurrir, cierra y abre la aplicación.'
            : 'El error se repite al reintentar. Cierra la aplicación por completo y vuelve a abrirla.'}
        </Text>
        <Text style={styles.detail} numberOfLines={4}>
          {error.message}
        </Text>
        {canRetry ? (
          <TouchableOpacity
            style={styles.button}
            onPress={this.handleRetry}
            accessibilityRole="button"
            accessibilityLabel="Reintentar"
          >
            <Text style={styles.buttonText}>Reintentar</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: '#4B5563',
  },
  detail: {
    fontSize: 12,
    textAlign: 'center',
    color: '#9CA3AF',
  },
  button: {
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: '#2563EB',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
