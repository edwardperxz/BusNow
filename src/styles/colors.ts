// Paleta de BusNow. El verde de la carrocería del logo es la marca; el ámbar es el
// "letrero de destino": se reserva para lo que está en vivo o pide atención.
export const Brand = {
  green900: '#00261B',
  green800: '#003224',
  green700: '#003D2D',
  green600: '#0A5A43',
  green500: '#0F7A59',
  green300: '#5FD3A6',
  green100: '#D5EBE1',
  green50: '#ECF6F1',
  amber500: '#E09F3E',
  amber300: '#F4B942',
  white: '#FFFFFF',
} as const;

// Líneas sobre el mapa, iguales en tema claro y oscuro. Sin verdes: se perderían en la vegetación
// de la vista híbrida y en los parques. Todos admiten texto blanco encima.
export const MapTrace = {
  bus: ['#1D4ED8', '#BE185D', '#7C3AED', '#B91C1C', '#0369A1', '#86198F'],
  /** Borde sobre fondos oscuros (híbrido o mapa oscuro): separa la línea del terreno. */
  casingOnDark: '#FFFFFF',
  /** Pin del punto de partida. */
  originPin: '#7C3AED',
  /** Caminata: línea continua que contrasta con el fondo (oscura en mapa claro, blanca en el resto). */
  walk: '#374151',
  walkOnDark: '#FFFFFF',
} as const;

export const LightTheme = {
  primary: Brand.green700,
  white: '#FFFFFF', // superficie de tarjetas y paneles (en oscuro NO es blanco)
  secondary: '#163C78',
  secondaryLight: '#B76D68',
  accent: Brand.amber500,
  error: '#B91C1C',

  // Roles semánticos
  background: '#F2F6F4',
  surface: '#FFFFFF',
  surfaceAlt: '#E9F0EC',
  border: '#DDE6E1',
  text: '#13201B',
  textMuted: '#56655E',
  primaryText: Brand.green700, // texto e iconos de marca sobre una superficie
  primarySoft: Brand.green50,
  onPrimary: '#FFFFFF',
  header: Brand.green700,
  onHeader: '#FFFFFF',
  onHeaderMuted: 'rgba(255,255,255,0.78)',
  headerControl: 'rgba(255,255,255,0.14)',
  accentSoft: '#FCF1DE',
  accentText: '#8A5A12',
  onAccent: '#2A1B00',
  errorSoft: '#FCEBEB',
  scrim: 'rgba(0, 24, 17, 0.5)',

  gray100: '#F2F6F4',
  gray200: '#E2EAE6',
  gray300: '#CBD6D0',
  gray400: '#8A9A92',
  gray500: '#5F6F67',
  gray600: '#495750',
  gray700: '#34413B',
  gray800: '#1D2A24',
  gray900: '#111A16',

  busActive: Brand.green500,
  busInactive: '#6B7771',
  busMaintenance: Brand.amber500,
  busDelayed: '#B76D68',

  capacityLow: Brand.green500,
  capacityMedium: Brand.amber500,
  capacityHigh: '#B76D68',
  capacityFull: '#163C78',

  route1: Brand.green700,
  route2: '#163C78',
  route3: '#B7791F',
  route4: '#9C4F4A',
  route5: '#0F7A59',
  route6: '#5B3F8C',
};

export type AppColors = Record<keyof typeof LightTheme, string>;

export const DarkTheme: AppColors = {
  primary: '#0B7355',
  white: '#16221D',
  secondary: '#3F6FD1',
  secondaryLight: '#D47B76',
  accent: Brand.amber300,
  error: '#F26D6D',

  background: '#0C1411',
  surface: '#16221D',
  surfaceAlt: '#1E2D27',
  border: '#2A3B34',
  text: '#EEF5F1',
  textMuted: '#9FB1A8',
  primaryText: Brand.green300,
  primarySoft: '#14322A',
  onPrimary: '#FFFFFF',
  header: '#00352A',
  onHeader: '#FFFFFF',
  onHeaderMuted: 'rgba(255,255,255,0.74)',
  headerControl: 'rgba(255,255,255,0.12)',
  accentSoft: '#372A12',
  accentText: '#F7C766',
  onAccent: '#2A1B00',
  errorSoft: '#3A1D1D',
  scrim: 'rgba(0, 8, 5, 0.66)',

  gray100: '#0C1411',
  gray200: '#26362F',
  gray300: '#384B42',
  gray400: '#70847B',
  gray500: '#93A69D',
  gray600: '#B3C3BB',
  gray700: '#CEDAD4',
  gray800: '#E5EEE9',
  gray900: '#F4F9F6',

  busActive: Brand.green300,
  busInactive: '#8B9791',
  busMaintenance: Brand.amber300,
  busDelayed: '#D47B76',

  capacityLow: Brand.green300,
  capacityMedium: Brand.amber300,
  capacityHigh: '#D47B76',
  capacityFull: '#3F6FD1',

  route1: Brand.green300,
  route2: '#7AA2F0',
  route3: Brand.amber300,
  route4: '#E39A95',
  route5: '#35B98A',
  route6: '#B49AE6',
};

export const getTheme = (isDark: boolean): AppColors => (isDark ? DarkTheme : LightTheme);

// Export por defecto (tema claro para compatibilidad)
export const BusNowColors = LightTheme;

// Funciones utilitarias para obtener colores dinámicos
export const getBusStatusColor = (status: 'active' | 'inactive' | 'maintenance' | 'delayed'): string => {
  switch (status) {
    case 'active': return BusNowColors.busActive;
    case 'inactive': return BusNowColors.busInactive;
    case 'maintenance': return BusNowColors.busMaintenance;
    case 'delayed': return BusNowColors.busDelayed;
    default: return BusNowColors.busActive;
  }
};

export const getRouteColor = (routeNumber: number, theme: AppColors = BusNowColors): string => {
  const colors = [theme.route1, theme.route2, theme.route3, theme.route4, theme.route5, theme.route6];
  return colors[(routeNumber - 1) % colors.length];
};

export const getCapacityColor = (level: 'low' | 'medium' | 'high' | 'full'): string => {
  switch (level) {
    case 'low': return BusNowColors.capacityLow;
    case 'medium': return BusNowColors.capacityMedium;
    case 'high': return BusNowColors.capacityHigh;
    case 'full': return BusNowColors.capacityFull;
    default: return BusNowColors.capacityLow;
  }
};

// Estilos comunes minimalistas
export const CommonStyles = {
  // Sombras elegantes y sutiles
  cardShadow: {
    shadowColor: BusNowColors.gray800,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  
  softShadow: {
    shadowColor: BusNowColors.gray600,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },

  // Bordes minimalistas
  border: {
    borderWidth: 1,
    borderColor: BusNowColors.gray200,
  },
  
  borderRadius: {
    small: 8,
    medium: 12,
    large: 16,
    extraLarge: 24,
  },

  // Espaciado consistente y armonioso
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 40,
  },

  // Tipografía mejorada y legible
  typography: {
    h1: { 
      fontSize: 28, 
      fontWeight: '700' as const, 
      color: BusNowColors.gray800,
      lineHeight: 34 
    },
    h2: { 
      fontSize: 24, 
      fontWeight: '600' as const, 
      color: BusNowColors.gray800,
      lineHeight: 30 
    },
    h3: { 
      fontSize: 20, 
      fontWeight: '600' as const, 
      color: BusNowColors.gray700,
      lineHeight: 26 
    },
    body: { 
      fontSize: 16, 
      fontWeight: '400' as const, 
      color: BusNowColors.gray700,
      lineHeight: 22 
    },
    bodyMedium: { 
      fontSize: 16, 
      fontWeight: '500' as const, 
      color: BusNowColors.gray700,
      lineHeight: 22 
    },
    caption: { 
      fontSize: 14, 
      fontWeight: '400' as const, 
      color: BusNowColors.gray500,
      lineHeight: 20 
    },
    small: { 
      fontSize: 12, 
      fontWeight: '400' as const, 
      color: BusNowColors.gray500,
      lineHeight: 16 
    },
  },

  // Componentes reutilizables
  container: {
    flex: 1,
    backgroundColor: BusNowColors.gray100,
    paddingHorizontal: 16,
  },

  card: (colors = BusNowColors) => ({
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 16,
    ...CommonStyles.cardShadow,
  }),

  input: (colors = BusNowColors) => ({
    borderWidth: 1,
    borderColor: colors.gray300,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.gray800,
    backgroundColor: colors.white,
  }),

  tableRow: (colors = BusNowColors) => ({
    borderWidth: 1,
    borderColor: colors.gray200,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  }),

  primaryButton: (colors = BusNowColors) => ({
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  }),

  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700' as const,
  },

  secondaryButton: (colors = BusNowColors) => ({
    flex: 1,
    borderWidth: 1,
    borderColor: colors.gray300,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.white,
  }),

  secondaryButtonText: (colors = BusNowColors) => ({
    color: colors.gray700,
    fontWeight: '600' as const,
  }),

  button: {
    primary: {
      backgroundColor: BusNowColors.primary,
      borderRadius: 12,
      paddingVertical: 14,
      paddingHorizontal: 24,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    secondary: {
      backgroundColor: BusNowColors.white,
      borderRadius: 12,
      paddingVertical: 14,
      paddingHorizontal: 24,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      borderWidth: 1,
      borderColor: BusNowColors.gray300,
    },
  },

  // Colores de fondo suaves
  background: {
    primary: BusNowColors.gray100,
    card: BusNowColors.white,
    accent: '#F8FAFC',
  },
};

export default BusNowColors;