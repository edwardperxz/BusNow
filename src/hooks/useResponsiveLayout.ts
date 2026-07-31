import { Platform, useWindowDimensions } from 'react-native';

export type ResponsiveBreakpoint = 'phone-sm' | 'phone' | 'tablet' | 'desktop';

function getBreakpoint(width: number): ResponsiveBreakpoint {
  if (width < 360) return 'phone-sm';
  if (width < 768) return 'phone';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const breakpoint = getBreakpoint(width);
  const isPortrait = height >= width;
  const isLandscape = !isPortrait;

  const horizontalPadding =
    breakpoint === 'desktop' ? 36 : breakpoint === 'tablet' ? 24 : breakpoint === 'phone-sm' ? 12 : 16;

  const contentMaxWidth =
    breakpoint === 'desktop' ? 980 : breakpoint === 'tablet' ? 760 : undefined;

  const cardPadding = breakpoint === 'desktop' ? 24 : breakpoint === 'tablet' ? 20 : 16;

  const titleSize =
    breakpoint === 'desktop' ? 32 : breakpoint === 'tablet' ? 30 : breakpoint === 'phone-sm' ? 24 : 28;

  const subtitleSize = breakpoint === 'phone-sm' ? 14 : 16;

  return {
    width,
    height,
    breakpoint,
    isPortrait,
    isLandscape,
    isSmallPhone: breakpoint === 'phone-sm',
    isTablet: breakpoint === 'tablet',
    isDesktop: breakpoint === 'desktop',
    isWeb: Platform.OS === 'web',
    horizontalPadding,
    contentMaxWidth,
    cardPadding,
    titleSize,
    subtitleSize,
  };
}
