import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import AppErrorBoundary from './src/components/AppErrorBoundary';
import AppAlertHost from './src/components/feedback/AppAlertHost';
import CustomTabNavigator from './src/components/navigation/CustomTabNavigator';
import AnimatedSplashGate from './src/components/splash/AnimatedSplashGate';
import { SettingsProvider } from './src/context/SettingsContext';
import { SearchProvider } from './src/context/SearchContext';
import { NavChromeProvider } from './src/context/NavChromeContext';
import { AuthProvider } from './src/context/AuthContext';
import { FavoritesProvider } from './src/context/FavoritesContext';
import AppQueryProvider from './src/providers/AppQueryProvider';
import { configureNotificationHandler } from './src/services/notificationService';
import { installGlobalErrorHandler } from './src/services/globalErrorHandler';
// Importado por su efecto secundario: registra la tarea de ubicación en segundo plano del
// conductor (TaskManager.defineTask) al arranque, incluso si el SO relanza la app en headless
// para el foreground service.
import './src/services/driverBackgroundLocation';

// Antes que nada: un error durante el arranque también tiene que verse.
installGlobalErrorHandler();

configureNotificationHandler();

// Mantener visible el splash nativo hasta que el splash animado de RN tome el control.
SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignorar: si no se puede prevenir el auto-ocultado, el gate anima igual.
});

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Por fuera de los proveedores: un fallo en cualquiera de ellos también tiene que acabar
            en la pantalla de error, no en una app que se cierra sola. */}
        <AppErrorBoundary>
          <SettingsProvider>
            <AppQueryProvider>
              <AuthProvider>
                <FavoritesProvider>
                  <SearchProvider>
                    <NavChromeProvider>
                      <AnimatedSplashGate>
                        <CustomTabNavigator />
                      </AnimatedSplashGate>
                    </NavChromeProvider>
                    {/* Host de diálogos: dentro de SettingsProvider para heredar el tema, y como
                        último hermano para que su Modal quede por encima de todo lo demás. */}
                    <AppAlertHost />
                  </SearchProvider>
                </FavoritesProvider>
              </AuthProvider>
            </AppQueryProvider>
          </SettingsProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}