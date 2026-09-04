import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BrandLogo from '../../../components/brand/BrandLogo';
import { getTheme } from '../../../styles/colors';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';

interface AuthScreenLayoutProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  subtitle: string;
  scrollable?: boolean;
  /**
   * Vuelta atrás. Sin esto la pantalla es un callejón sin salida: aquí no se pinta el menú
   * hamburguesa y en Android el botón físico tampoco tenía a dónde ir, así que un invitado que
   * entraba a iniciar sesión solo podía salir cerrando la aplicación.
   */
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
}

export default function AuthScreenLayout({
  colors,
  title,
  subtitle,
  scrollable = false,
  onBack,
  backLabel,
  children,
}: AuthScreenLayoutProps) {
  const { horizontalPadding, contentMaxWidth, titleSize, subtitleSize, isSmallPhone } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const content = (
    <View
      style={[
        styles.content,
        {
          paddingHorizontal: horizontalPadding,
          width: '100%',
          maxWidth: contentMaxWidth ?? 520,
          alignSelf: 'center',
        },
      ]}
    >
      {/* El fondo de esta pantalla es siempre `colors.white`, así que el logo va en su versión oscura. */}
      <BrandLogo surface="light" width={isSmallPhone ? 132 : 156} style={styles.brand} />
      <Text style={[styles.title, { color: colors.gray900, fontSize: titleSize }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.gray600, fontSize: subtitleSize, marginBottom: isSmallPhone ? 20 : 24 }]}>{subtitle}</Text>
      {children}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.white }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {onBack ? (
        <TouchableOpacity
          style={[styles.backButton, { top: insets.top + 8, left: Math.max(horizontalPadding - 8, 8) }]}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={backLabel ?? 'Volver'}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.gray700} />
        </TouchableOpacity>
      ) : null}

      {scrollable ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>{content}</ScrollView>
      ) : (
        content
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backButton: {
    position: 'absolute',
    zIndex: 10,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 32,
  },
  brand: {
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: {
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
  },
});
