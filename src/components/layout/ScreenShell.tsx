import React from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

interface ScreenShellProps {
  children: React.ReactNode;
  backgroundColor: string;
  contentStyle?: ViewStyle;
  scrollable?: boolean;
}

export default function ScreenShell({ children, backgroundColor, contentStyle, scrollable = false }: ScreenShellProps) {
  const { isSmallPhone, isTablet, isDesktop, contentMaxWidth } = useResponsiveLayout();

  const decorTopSize = isDesktop ? 320 : isTablet ? 280 : isSmallPhone ? 220 : 260;
  const decorBottomSize = isDesktop ? 280 : isTablet ? 240 : isSmallPhone ? 180 : 220;
  const decorTopStyle = {
    width: decorTopSize,
    height: decorTopSize,
    borderRadius: decorTopSize / 2,
    top: isSmallPhone ? -90 : -120,
    right: isSmallPhone ? -70 : -80,
  };
  const decorBottomStyle = {
    width: decorBottomSize,
    height: decorBottomSize,
    borderRadius: decorBottomSize / 2,
    bottom: isSmallPhone ? -80 : -100,
    left: isSmallPhone ? -60 : -70,
  };

  const responsiveContentStyle: ViewStyle = {
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  };

  const content = scrollable ? (
    <ScrollView contentContainerStyle={[styles.scrollContent, responsiveContentStyle, contentStyle]}>{children}</ScrollView>
  ) : (
    <View style={[styles.content, responsiveContentStyle, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]}> 
      <View style={[styles.decorTopRight, decorTopStyle, { backgroundColor: 'rgba(224, 159, 62, 0.12)' }]} />
      <View style={[styles.decorBottomLeft, decorBottomStyle, { backgroundColor: 'rgba(22, 60, 120, 0.08)' }]} />
      {content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  decorTopRight: {
    position: 'absolute',
  },
  decorBottomLeft: {
    position: 'absolute',
  },
});