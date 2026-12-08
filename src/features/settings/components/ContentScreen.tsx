import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppHeader from '../../../components/ui/AppHeader';
import { contentWidth, radius, type } from '../../../styles/tokens';
import { CommonStyles } from '../../../styles/colors';
import { useAppTheme } from '../../../hooks/useAppTheme';
import type { ContentDocument } from '../content/legal';

interface ContentScreenProps {
  document: ContentDocument;
  /** Etiqueta accesible/visible del botón atrás (ej. "Configuración") */
  updatedLabel: string;
  onBack: () => void;
}

/**
 * Pantalla genérica para documentos de contenido (FAQ, Privacidad, Términos).
 * Renderiza un header con botón atrás, título, fecha de actualización y
 * una lista de secciones (encabezado + cuerpo).
 */
export default function ContentScreen({ document, updatedLabel, onBack }: ContentScreenProps) {
  const { colors } = useAppTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <AppHeader title={document.title} onBack={onBack} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: CommonStyles.spacing.lg,
          paddingBottom: CommonStyles.spacing.xxl,
          width: '100%', maxWidth: contentWidth.reading, alignSelf: 'center',
        }}
      >
        <Text style={[type.overline, styles.updatedAt, { color: colors.textMuted }]}>
          {`${updatedLabel} · ${document.updatedAt}`}
        </Text>

        {document.sections.map((section, index) => (
          <View key={index} style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.heading, { color: colors.gray800 }]}>{section.heading}</Text>
            <Text style={[styles.body, { color: colors.gray600 }]}>{section.body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  updatedAt: {
    marginBottom: CommonStyles.spacing.lg,
  },
  section: {
    marginBottom: 12,
    padding: CommonStyles.spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  heading: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: CommonStyles.spacing.xs,
    lineHeight: 22,
  },
  body: {
    fontSize: 15,
    lineHeight: 23,
  },
});
