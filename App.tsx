import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import CustomTabNavigator from './src/components/navigation/CustomTabNavigator';
import { SettingsProvider } from './src/context/SettingsContext';
import { SearchProvider } from './src/context/SearchContext';
import { AuthProvider } from './src/context/AuthContext';
import AppQueryProvider from './src/providers/AppQueryProvider';
import { configureNotificationHandler } from './src/services/notificationService';

configureNotificationHandler();

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <AppQueryProvider>
            <AuthProvider>
              <SearchProvider>
                <CustomTabNavigator />
              </SearchProvider>
            </AuthProvider>
          </AppQueryProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}