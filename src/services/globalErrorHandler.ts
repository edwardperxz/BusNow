import { showAlert } from './appAlert';
import { translate } from './i18n';

/** Último error capturado, para poder mostrarlo también desde la interfaz si hace falta. */
let lastError: { message: string; stack: string; isFatal: boolean; at: string } | null = null;

export function getLastGlobalError() {
  return lastError;
}

/**
 * Captura los errores de JavaScript que NO pasan por el render.
 *
 * Hay tres formas distintas de que esta app se cierre y cada una necesita su propia red:
 *  - Error durante el render → lo atrapa `AppErrorBoundary`.
 *  - Excepción del mapa nativo → no se puede atrapar desde JavaScript, solo se ve en logcat/Xcode.
 *  - **Error fatal fuera del render** (un callback como `onRegionChangeComplete`, una promesa sin
 *    `catch`, un temporizador) → no lo ve el error boundary, y el manejador por defecto de React
 *    Native lo trata como fatal: cierra el proceso. En una build de release eso es exactamente
 *    "la app se cerró sola", sin mensaje ni rastro.
 *
 * Esto cubre el tercer caso: se queda con el error, lo enseña y NO delega en el manejador por
 * defecto cuando es fatal, que es lo que mataba el proceso. La app puede quedar en un estado
 * degradado, pero es preferible a desaparecer — y sobre todo deja ver el mensaje.
 */
export function installGlobalErrorHandler(): void {
  const runtime = globalThis as unknown as {
    ErrorUtils?: {
      setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
      getGlobalHandler?: () => ((error: Error, isFatal?: boolean) => void) | undefined;
    };
  };

  const errorUtils = runtime.ErrorUtils;
  if (!errorUtils?.setGlobalHandler) {
    return;
  }

  const previousHandler = errorUtils.getGlobalHandler?.();

  errorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    const stack = String(error?.stack ?? '').split('\n').slice(0, 8).join('\n');
    lastError = {
      message: String(error?.message ?? error),
      stack,
      isFatal: Boolean(isFatal),
      at: new Date().toISOString(),
    };

    console.error(`[BusNow] Error JS ${isFatal ? 'FATAL' : 'no fatal'}:`, error);

    try {
      // El mensaje técnico (con stack) es para depurar, no para el pasajero: en una build de
      // release verlo no le dice nada y parece que la app se rompió del todo. Ahí se le avisa en
      // castellano y se le deja seguir usando lo que sigue funcionando; el detalle queda en
      // `lastError` y en el log nativo.
      if (__DEV__) {
        showAlert(isFatal ? translate('system.fatalTitle') : 'Error', `${lastError.message}\n\n${stack}`, [
          { text: translate('system.understood') },
        ]);
      } else if (isFatal) {
        showAlert(
          translate('system.errorTitle'),
          translate('system.fatalMessage'),
          [{ text: translate('system.understood') }]
        );
      }
    } catch {
      // Si ni el Alert se puede mostrar, al menos queda el log nativo y `lastError`.
    }

    // Solo se delega cuando NO es fatal: delegar en el fatal es lo que cierra la aplicación.
    if (!isFatal) {
      previousHandler?.(error, isFatal);
    }
  });
}
