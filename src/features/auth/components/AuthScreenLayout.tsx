import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import BrandLogo from '../../../components/brand/BrandLogo';
import IconButton from '../../../components/ui/IconButton';
import RouteStripe from '../../../components/ui/RouteStripe';
import { getTheme } from '../../../styles/colors';
import { contentWidth, radius, spacing, type } from '../../../styles/tokens';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';
import { translate } from '../../../services/i18n';

interface AuthScreenLayoutProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  subtitle: string;
  /**
   * Vuelta atrás. Sin esto la pantalla es un callejón sin salida: aquí no se pinta el menú
   * hamburguesa y en Android el botón físico tampoco tenía a dónde ir, así que un invitado que
   * entraba a iniciar sesión solo podía salir cerrando la aplicación.
   */
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
}

/** Acceso y registro: panel de marca arriba (o a la izquierda si hay ancho) y formulario. */
export default function AuthScreenLayout({ colors, title, subtitle, onBack, backLabel, children }: AuthScreenLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const split = width >= 840 || (width > height && width >= 600);
  const compact = height < 700;

  const brand = (
    <View
      style={[
        styles.brand,
        split ? styles.brandSplit : styles.brandTop,
        { backgroundColor: colors.header, paddingTop: insets.top + spacing.sm, paddingLeft: insets.left + horizontalPadding },
      ]}
    >
      <StatusBar style="light" />
      {onBack ? (
        <IconButton
          icon="chevron-back"
          label={backLabel ?? translate('system.back')}
          onPress={onBack}
          color={colors.onHeader}
          backgroundColor={colors.headerControl}
        />
      ) : null}
      <View style={styles.brandBody}>
        <BrandLogo surface="dark" width={split ? 180 : compact ? 104 : 136} withClearSpace={false} />
        <RouteStripe width={88} />
      </View>
    </View>
  );

  const form = (
    <View style={[styles.form, { paddingHorizontal: horizontalPadding, paddingBottom: insets.bottom + spacing.lg }]}>
      <Text style={[type.display, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[type.body, styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
      {children}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.surface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {split ? (
        <View style={styles.row}>
          {brand}
          <ScrollView style={styles.flex} contentContainerStyle={styles.centered} keyboardShouldPersistTaps="handled">
            {form}
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.grow} keyboardShouldPersistTaps="handled" bounces={false}>
          {brand}
          {form}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  row: { flex: 1, flexDirection: 'row' },
  centered: { flexGrow: 1, justifyContent: 'center', paddingTop: spacing.lg },
  brand: { paddingRight: spacing.md },
  brandTop: { borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, paddingBottom: spacing.lg },
  brandSplit: { width: '40%', maxWidth: 460, paddingBottom: spacing.md },
  brandBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  form: { width: '100%', maxWidth: contentWidth.form, alignSelf: 'center', paddingTop: spacing.lg },
  subtitle: { marginTop: spacing.xs, marginBottom: spacing.lg },
});
