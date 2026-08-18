import React from 'react';
import { useSettings } from '../context/SettingsContext';
import { AppNavigation, AppScreen } from '../types/navigation';
import ContentScreen from '../features/settings/components/ContentScreen';
import { getPrivacyDocument } from '../features/settings/content/legal';

interface PrivacyPolicyScreenProps {
  navigation: AppNavigation;
  /** Pantalla a la que se regresa al pulsar atrás (por defecto ajustes). */
  backScreen?: AppScreen;
}

export default function PrivacyPolicyScreen({ navigation, backScreen = 'settings' }: PrivacyPolicyScreenProps) {
  const { language, t } = useSettings();

  return (
    <ContentScreen
      document={getPrivacyDocument(language)}
      updatedLabel={t('settings.lastUpdated')}
      onBack={() => (navigation.goBack ? navigation.goBack() : navigation.navigate(backScreen))}
    />
  );
}
