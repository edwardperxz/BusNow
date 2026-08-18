import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
  const whiteOnDark = colors.white === '#1F1F1F' ? '#FFFFFF' : colors.white;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.gray100 }} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={updatedLabel}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={22} color={whiteOnDark} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: whiteOnDark }]} numberOfLines={1}>
          {document.title}
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: CommonStyles.spacing.lg,
          paddingBottom: CommonStyles.spacing.xxl,
        }}
      >
        <Text style={[styles.updatedAt, { color: colors.gray500 }]}>
          {`${updatedLabel} · ${document.updatedAt}`}
        </Text>

        {document.sections.map((section, index) => (
          <View key={index} style={styles.section}>
            <Text style={[styles.heading, { color: colors.gray800 }]}>{section.heading}</Text>
            <Text style={[styles.body, { color: colors.gray600 }]}>{section.body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: CommonStyles.spacing.md,
    paddingVertical: CommonStyles.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: CommonStyles.spacing.sm,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    flex: 1,
  },
  updatedAt: {
    fontSize: 12,
    marginBottom: CommonStyles.spacing.lg,
  },
  section: {
    marginBottom: CommonStyles.spacing.lg,
  },
  heading: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: CommonStyles.spacing.xs,
    lineHeight: 22,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
});
