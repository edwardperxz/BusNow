import { Alert } from 'react-native';
import { translate } from './i18n';

/**
 * Diálogos que también funcionan en web.
 *
 * `Alert.alert` de react-native-web es literalmente un método vacío (`static alert() {}`), así que
 * en el navegador todas las confirmaciones desaparecen sin dejar rastro: el diálogo no se pinta y,
 * como la acción real vive dentro del `onPress` de un botón, tampoco se ejecuta nunca. Cerrar
 * sesión, borrar un favorito o limpiar el historial se convierten en botones muertos.
 *
 * `showAlert` mantiene deliberadamente la misma firma que `Alert.alert` para que sustituirlo sea
 * mecánico, pero delega en un host de React (`AppAlertHost`) que pinta un `Modal` propio — y ese sí
 * funciona igual en iOS, Android y web. Si el host todavía no está montado (por ejemplo durante el
 * arranque, antes del primer render), cae al `Alert` nativo, que en móvil sigue siendo válido.
 */

export type AppAlertButtonStyle = 'default' | 'cancel' | 'destructive';

export interface AppAlertButton {
  text: string;
  onPress?: () => void;
  style?: AppAlertButtonStyle;
}

export interface AppAlertOptions {
  /** Si es `false`, tocar fuera del diálogo no lo cierra. Por defecto `true`. */
  cancelable?: boolean;
  /** Se invoca cuando el diálogo se cierra tocando fuera, sin elegir ningún botón. */
  onDismiss?: () => void;
}

export interface AppAlertRequest {
  title: string;
  message?: string;
  buttons: AppAlertButton[];
  options?: AppAlertOptions;
}

type AlertHandler = (request: AppAlertRequest) => void;

let handler: AlertHandler | null = null;

/** Lo llama `AppAlertHost` al montarse. Devuelve la función para darse de baja. */
export function registerAlertHandler(next: AlertHandler): () => void {
  handler = next;
  return () => {
    if (handler === next) {
      handler = null;
    }
  };
}

/** Mismo contrato que `Alert.alert`, pero visible y operativo también en web. */
export function showAlert(
  title: string,
  message?: string,
  buttons?: AppAlertButton[],
  options?: AppAlertOptions
): void {
  // Sin botones explícitos, un único "Entendido" que solo cierra — igual que hace el Alert nativo.
  const resolvedButtons: AppAlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: translate('system.understood') }];

  if (handler) {
    handler({ title, message, buttons: resolvedButtons, options });
    return;
  }

  // Todavía no hay host montado: en móvil el Alert nativo cumple; en web no hace nada, pero es
  // exactamente el comportamiento que ya había y no empeora nada.
  Alert.alert(title, message, resolvedButtons, options);
}
