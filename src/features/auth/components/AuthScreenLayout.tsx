import React from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getTheme } from '../../../styles/colors';
import { useResponsiveLayout } from '../../../hooks/useResponsiveLayout';

interface AuthScreenLayoutProps {
  colors: ReturnType<typeof getTheme>;
  title: string;
  subtitle: string;
  scrollable?: boolean;
  children: React.ReactNode;
}

export default function AuthScreenLayout({
  colors,
  title,
  subtitle,
  scrollable = false,
  children,
}: AuthScreenLayoutProps) {
  const { horizontalPadding, contentMaxWidth, titleSize, subtitleSize, isSmallPhone } = useResponsiveLayout();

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
      <View style={[styles.brandBadge, { backgroundColor: `${colors.primary}12` }]}>
        <Image
          source={require('../../../../assets/icon.png')}
          style={styles.brandImage}
          resizeMode="contain"
          accessibilityRole="image"
          accessibilityLabel="BusNow"
        />
      </View>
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
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 32,
  },
  brandBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 83, 164, 0.14)',
  },
  brandImage: {
    width: 48,
    height: 48,
    borderRadius: 12,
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
