import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppHeader from '../../../components/ui/AppHeader';
import { contentWidth, radius, type } from '../../../styles/tokens';
import { CommonStyles } from '../../../styles/colors';
import { useAppTheme } from '../../../hooks/useAppTheme';
import { useWideWeb } from '../../../hooks/useWideWeb';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import type { ContentDocument } from '../content/legal';

interface ContentScreenProps {
  document: ContentDocument;
  /** Etiqueta accesible/visible del botón atrás (ej. "Configuración") */
  updatedLabel: string;
  onBack: () => void;
}

const INDEX_WIDTH = 260;

/**
 * Pantalla genérica para documentos de contenido (FAQ, Privacidad, Términos).
 * Renderiza un header con botón atrás, título, fecha de actualización y
 * una lista de secciones (encabezado + cuerpo).
 *
 * En la web ancha el documento se lee como en un sitio de escritorio: un índice fijo a la izquierda
 * que lleva a cada sección y el texto en una columna de lectura a la derecha.
 */
export default function ContentScreen({ document, updatedLabel, onBack }: ContentScreenProps) {
  const { colors } = useAppTheme();
  const wideWeb = useWideWeb();
  const { horizontalPadding } = useResponsiveLayout();
  const scrollRef = useRef<ScrollView>(null);
  const offsets = useRef<number[]>([]);
  const [current, setCurrent] = useState(0);

  const goTo = (index: number) => {
    setCurrent(index);
    scrollRef.current?.scrollTo({ y: Math.max(0, (offsets.current[index] ?? 0) - CommonStyles.spacing.md), animated: true });
  };

  const sections = document.sections.map((section, index) => (
    <View
      key={index}
      onLayout={(event) => {
        offsets.current[index] = event.nativeEvent.layout.y;
      }}
      style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.heading, { color: colors.gray800 }]} accessibilityRole="header">
        {section.heading}
      </Text>
      <Text style={[styles.body, { color: colors.gray600 }]}>{section.body}</Text>
    </View>
  ));

  const updatedAt = (
    <Text style={[type.overline, styles.updatedAt, { color: colors.textMuted }]}>
      {`${updatedLabel} · ${document.updatedAt}`}
    </Text>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <AppHeader title={document.title} onBack={onBack} maxWidth={wideWeb ? contentWidth.list : undefined} />

      {wideWeb ? (
        <View style={[styles.wideRow, { paddingHorizontal: horizontalPadding }]}>
          <ScrollView style={styles.index} contentContainerStyle={styles.indexContent}>
            <View style={styles.indexMeta}>{updatedAt}</View>
            {document.sections.map((section, index) => {
              const active = index === current;
              return (
                <Pressable
                  key={index}
                  onPress={() => goTo(index)}
                  accessibilityRole="link"
                  accessibilityState={{ selected: active }}
                  style={({ hovered }: { hovered?: boolean }) => [
                    styles.indexItem,
                    active && { backgroundColor: colors.primarySoft },
                    !active && hovered && { backgroundColor: colors.surfaceAlt },
                  ]}
                >
                  <Text
                    style={[styles.indexText, { color: active ? colors.primaryText : colors.gray600 }, active && styles.indexTextActive]}
                    numberOfLines={2}
                  >
                    {section.heading}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.wideContent}
            scrollEventThrottle={64}
            onScroll={(event) => {
              const y = event.nativeEvent.contentOffset.y + 80;
              let next = 0;
              offsets.current.forEach((offset, index) => {
                if (offset <= y) next = index;
              });
              if (next !== current) setCurrent(next);
            }}
          >
            {sections}
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: CommonStyles.spacing.lg,
            paddingBottom: CommonStyles.spacing.xxl,
            width: '100%', maxWidth: contentWidth.reading, alignSelf: 'center',
          }}
        >
          {updatedAt}
          {sections}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  updatedAt: {
    marginBottom: CommonStyles.spacing.lg,
  },
  wideRow: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    maxWidth: contentWidth.list,
    alignSelf: 'center',
    gap: CommonStyles.spacing.xl,
  },
  index: {
    width: INDEX_WIDTH,
    flexGrow: 0,
  },
  indexContent: {
    paddingRight: 4,
    paddingTop: CommonStyles.spacing.lg,
    paddingBottom: CommonStyles.spacing.lg,
    gap: 2,
  },
  indexMeta: {
    paddingHorizontal: 12,
  },
  indexItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
  },
  indexText: {
    fontSize: 14,
    lineHeight: 20,
  },
  indexTextActive: {
    fontWeight: '600',
  },
  wideContent: {
    paddingTop: CommonStyles.spacing.lg,
    paddingBottom: CommonStyles.spacing.xxl,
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
