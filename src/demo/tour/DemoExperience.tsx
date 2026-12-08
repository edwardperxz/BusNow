import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import BrandLogo from '../../components/brand/BrandLogo';
import Button from '../../components/ui/Button';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSettings, type Language } from '../../context/SettingsContext';
import { contentWidth, elevation, radius, spacing, type } from '../../styles/tokens';
import DemoBanner from '../DemoBanner';
import FeedbackForm from './FeedbackForm';
import { TOUR_STEPS, UI } from './content';

type Phase = 'language' | 'tour' | 'feedback' | 'done' | 'app';

/** Proporción de las capturas (780 × 1642). */
const SCREEN_RATIO = 780 / 1642;

/** Con `?app` en la dirección se entra directo a la app, sin recorrido. */
const startsInApp = () => /[?&]app\b/.test(globalThis.location?.search ?? '');

/**
 * Presentación de la demo: idioma, recorrido guiado, opinión y, solo si se quiere, la app.
 * La app no se monta hasta entonces, así el recorrido carga rápido.
 */
export default function DemoExperience({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const { language, setLanguage } = useSettings();
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>(() => (startsInApp() ? 'app' : 'language'));
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(false);

  const ui = UI[language];
  const wide = width >= 820;

  const restart = () => {
    setIndex(0);
    setPhase('tour');
  };

  if (phase === 'app') {
    return (
      <>
        <DemoBanner onShowTour={restart} />
        {children}
      </>
    );
  }

  const choose = (value: Language) => {
    void setLanguage(value);
    restart();
  };

  if (phase === 'language') {
    return (
      <View style={[styles.screen, styles.centered, { backgroundColor: colors.header }]}>
        <View style={[styles.modal, elevation.overlay, { backgroundColor: colors.surface }]}>
          <BrandLogo width={140} />
          <Text style={[type.title, styles.textCenter, { color: colors.text }]} accessibilityRole="header">
            Elige tu idioma{'\n'}Choose your language
          </Text>
          <Button label="Español" onPress={() => choose('es')} style={styles.stretch} />
          <Button label="English" onPress={() => choose('en')} style={styles.stretch} />
        </View>
      </View>
    );
  }

  if (phase === 'feedback' || phase === 'done') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.header }} contentContainerStyle={styles.scrollCentered}>
        <View style={[styles.modal, elevation.overlay, { backgroundColor: colors.surface }]}>
          {phase === 'feedback' ? (
            <FeedbackForm
              language={language}
              onSent={() => {
                setSent(true);
                setPhase('done');
              }}
              onSkip={() => setPhase('done')}
            />
          ) : (
            <>
              <Ionicons name="checkmark-circle" size={56} color={colors.primaryText} />
              <Text style={[type.title, styles.textCenter, { color: colors.text }]}>
                {sent ? ui.thanksTitle : ui.skippedTitle}
              </Text>
              <Text style={[type.body, styles.textCenter, { color: colors.textMuted }]}>{ui.thanksBody}</Text>
              <Button label={ui.explore} onPress={() => setPhase('app')} style={styles.stretch} />
              <Button label={ui.again} onPress={restart} variant="secondary" style={styles.stretch} />
            </>
          )}
        </View>
      </ScrollView>
    );
  }

  const steps = TOUR_STEPS[language];
  const step = steps[index];
  const last = index === steps.length - 1;
  const phoneHeight = wide ? Math.min(height - 190, 680) : Math.max(300, Math.min(height - 400, 560));

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.topBar}>
        <View style={styles.progress} accessibilityLabel={`${index + 1} / ${steps.length}`}>
          {steps.map((item, i) => (
            <View
              key={item.title}
              style={[styles.progressBar, { backgroundColor: i <= index ? colors.primary : colors.border }]}
            />
          ))}
        </View>
        <Pressable onPress={() => setPhase('feedback')} hitSlop={12} accessibilityRole="button">
          <Text style={[type.bodyStrong, { color: colors.primaryText }]}>{ui.skip}</Text>
        </Pressable>
      </View>

      {/* La clave devuelve el desplazamiento arriba al cambiar de paso. */}
      <ScrollView key={index} style={{ flex: 1 }} contentContainerStyle={styles.scrollCentered}>
        <View style={[styles.step, wide && step.kind === 'screen' && styles.stepWide]}>
          <View style={[styles.copy, wide && step.kind === 'screen' && styles.copyWide]}>
            {step.kind === 'intro' ? <BrandLogo width={150} /> : null}
            <Text style={[type.overline, { color: colors.accentText }]}>{step.label}</Text>
            <Text style={[type.display, { color: colors.text }]} accessibilityRole="header">{step.title}</Text>
            <Text style={[type.body, { color: colors.textMuted }]}>{step.body}</Text>
            {step.kind === 'list'
              ? step.items.map((item) => (
                  <View key={item.title} style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Ionicons name={item.icon} size={26} color={colors.primaryText} />
                    <View style={{ flex: 1 }}>
                      <Text style={[type.bodyStrong, { color: colors.text }]}>{item.title}</Text>
                      <Text style={[type.caption, { color: colors.textMuted }]}>{item.text}</Text>
                    </View>
                  </View>
                ))
              : null}
          </View>
          {step.kind === 'screen' ? (
            <View style={[styles.phone, elevation.raised, { borderColor: colors.header }]}>
              <Image
                source={step.image}
                style={{ height: phoneHeight, width: phoneHeight * SCREEN_RATIO }}
                resizeMode="cover"
                accessibilityLabel={step.title}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {index > 0 ? (
          <Button label={ui.back} onPress={() => setIndex(index - 1)} variant="secondary" style={styles.footerButton} />
        ) : null}
        <Button
          label={last ? ui.toFeedback : ui.next}
          onPress={() => (last ? setPhase('feedback') : setIndex(index + 1))}
          style={styles.footerButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  scrollCentered: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  modal: {
    width: '100%',
    maxWidth: contentWidth.form,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
  },
  stretch: { alignSelf: 'stretch' },
  textCenter: { textAlign: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
    maxWidth: contentWidth.list,
    alignSelf: 'center',
    padding: spacing.md,
  },
  progress: { flex: 1, flexDirection: 'row', gap: 6 },
  progressBar: { flex: 1, height: 6, borderRadius: radius.pill },
  step: { width: '100%', maxWidth: contentWidth.form, alignItems: 'center', gap: spacing.lg },
  stepWide: { maxWidth: contentWidth.list, flexDirection: 'row-reverse', justifyContent: 'center', gap: spacing.xxl },
  copy: { alignSelf: 'stretch', gap: spacing.sm },
  copyWide: { flex: 1, alignSelf: 'center', maxWidth: contentWidth.form },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderRadius: radius.md },
  phone: { borderWidth: 8, borderRadius: radius.xl, overflow: 'hidden' },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    maxWidth: contentWidth.form,
    alignSelf: 'center',
    padding: spacing.md,
  },
  footerButton: { flex: 1 },
});
