import React from 'react';
import { useSettings } from '../context/SettingsContext';
import { AppNavigation } from '../types/navigation';
import ContentScreen from '../features/settings/components/ContentScreen';
import { getFaqDocument } from '../features/settings/content/legal';

interface FAQScreenProps {
  navigation: AppNavigation;
}

export default function FAQScreen({ navigation }: FAQScreenProps) {
  const { language, t } = useSettings();

  return (
    <ContentScreen
      document={getFaqDocument(language)}
      updatedLabel={t('settings.lastUpdated')}
      onBack={() => (navigation.goBack ? navigation.goBack() : navigation.navigate('settings'))}
    />
  );
}
