import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import BrandLogo from '../../components/brand/BrandLogo';
import Button from '../../components/ui/Button';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSettings, type Language } from '../../context/SettingsContext';
import { contentWidth, elevation, radius, spacing, type } from '../../styles/tokens';
import DemoBanner from '../DemoBanner';
import { DEMO_EMBED, type DemoStart } from '../embed';
import FeedbackForm from './FeedbackForm';
import { TOUR_STEPS, UI } from './content';

type Phase = 'language' | 'tour' | 'feedback' | 'done' | 'app';

/** Tamaño de teléfono con el que se dibuja la app dentro del recorrido. */
const PHONE = { width: 390, height: 780 };

/** Con `?app` en la dirección se entra directo a la app, sin recorrido. */
const startsInApp = () => /[?&]app\b/.test(globalThis.location?.search ?? '');

/** La app real, usable, situada en el momento que explica el paso. */
function LiveApp({ start, title }: { start: DemoStart; title: string }) {
  return (
    <View style={{ flex: 1, alignSelf: 'stretch' }}>
      <ActivityIndicator style={StyleSheet.absoluteFill} />
      {React.createElement('iframe', {
        key: start,
        src: `/?app&embed&start=${start}`,
        title,
        style: { position: 'relative', width: '100%', height: '100%', border: 0 },
      })}
    </View>
  );
}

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

  if (DEMO_EMBED) {
    return <>{children}</>;
  }

  if (phase === 'app') {
    return (
      <>
        <DemoBanner onShowTour={restart} onFeedback={() => setPhase('feedback')} />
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
  const live = step.kind === 'live';
  const scale = Math.min(1, (height - 190) / PHONE.height);

  const copy = (
    <View style={[styles.copy, wide && live && styles.copyWide, !wide && live && styles.copyCompact]}>
      {step.kind === 'intro' ? <BrandLogo width={150} /> : null}
      <Text style={[type.overline, { color: colors.accentText }]}>{step.label}</Text>
      <Text style={[!wide && live ? type.title : type.display, { color: colors.text }]} accessibilityRole="header">
        {step.title}
      </Text>
      <Text style={[!wide && live ? type.caption : type.body, { color: colors.textMuted }]}>{step.body}</Text>
      {step.kind === 'live' ? (
        <Text style={[!wide ? type.caption : type.bodyStrong, styles.tryIt, { color: colors.accentText, backgroundColor: colors.accentSoft }]}>
          {step.tryIt}
        </Text>
      ) : null}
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
  );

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
        <Pressable onPress={() => setPhase('app')} hitSlop={12} accessibilityRole="button">
          <Text style={[type.bodyStrong, { color: colors.primaryText }]}>{ui.tryApp}</Text>
        </Pressable>
        <Pressable onPress={() => setPhase('feedback')} hitSlop={12} accessibilityRole="button">
          <Text style={[type.bodyStrong, { color: colors.primaryText }]}>{ui.skip}</Text>
        </Pressable>
      </View>

      {step.kind === 'live' && !wide ? (
        // En pantallas estrechas la app ocupa todo el hueco, para poder tocarla con comodidad.
        <View style={{ flex: 1 }}>
          {copy}
          <View style={[styles.liveNarrow, { borderColor: colors.border }]}>
            <LiveApp start={step.start} title={step.title} />
          </View>
        </View>
      ) : (
        // La clave devuelve el desplazamiento arriba al cambiar de paso.
        <ScrollView key={index} style={{ flex: 1 }} contentContainerStyle={styles.scrollCentered}>
          <View style={[styles.step, live && styles.stepWide]}>
            {copy}
            {step.kind === 'live' ? (
              <View style={[styles.phone, elevation.raised, { borderColor: colors.header }]}>
                <View style={{ width: PHONE.width * scale, height: PHONE.height * scale, overflow: 'hidden' }}>
                  <View style={{ ...PHONE, transform: [{ scale }], transformOrigin: 'top left' }}>
                    <LiveApp start={step.start} title={step.title} />
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}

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
  copyCompact: { flexGrow: 0, flexShrink: 0, gap: 2, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  tryIt: { padding: spacing.sm, borderRadius: radius.sm },
  liveNarrow: { flex: 1, borderTopWidth: 1, borderBottomWidth: 1 },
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
