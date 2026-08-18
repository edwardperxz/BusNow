import React from 'react';
import { useSettings } from '../context/SettingsContext';
import { AppNavigation, AppScreen } from '../types/navigation';
import ContentScreen from '../features/settings/components/ContentScreen';
import { getTermsDocument } from '../features/settings/content/legal';

interface TermsScreenProps {
  navigation: AppNavigation;
  /** Pantalla a la que se regresa al pulsar atrás (por defecto ajustes). */
  backScreen?: AppScreen;
}

export default function TermsScreen({ navigation, backScreen = 'settings' }: TermsScreenProps) {
  const { language, t } = useSettings();

  return (
    <ContentScreen
      document={getTermsDocument(language)}
      updatedLabel={t('settings.lastUpdated')}
      onBack={() => (navigation.goBack ? navigation.goBack() : navigation.navigate(backScreen))}
    />
  );
}
