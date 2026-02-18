// ============================================================
// src/theme/index.ts - Système de design Wine Pro
// Esthétique : Luxury / Cave à vin — sombre, raffiné, élégant
// ============================================================

export const Colors = {
  // Palette principale - Cave & Vin
  burgundy: '#6B1A2A',
  burgundyLight: '#8B2A3E',
  burgundyDark: '#4A0F1C',
  
  gold: '#C9A84C',
  goldLight: '#E2C47A',
  goldDark: '#9B7A30',
  
  cream: '#F5EDD6',
  creamLight: '#FAF5E8',
  
  // Tons sombres (fond)
  dark: '#0D0608',
  darkCard: '#160B0E',
  darkElevated: '#1E0F13',
  darkBorder: '#2A1519',
  
  // Textes
  textPrimary: '#F5EDD6',
  textSecondary: '#B8A89A',
  textMuted: '#6B5A52',
  textOnLight: '#1A0A0E',
  
  // Status
  success: '#4CAF76',
  warning: '#F0A500',
  error: '#E05252',
  info: '#4A90D9',
  
  // Types de vin
  wineRed: '#722F37',
  wineWhite: '#E8D5A3',
  wineRose: '#E8A0B0',
  wineChampagne: '#F7DFA0',
  wineSparkling: '#A8D5C2',
  
  // Transparences
  overlay: 'rgba(13, 6, 8, 0.85)',
  cardOverlay: 'rgba(22, 11, 14, 0.95)',
  goldOverlay: 'rgba(201, 168, 76, 0.15)',
  
  white: '#FFFFFF',
  black: '#000000',
};

export const Fonts = {
  // Serif élégant pour les titres (esprit cave à vin premium)
  displaySerif: 'Playfair Display',
  displaySerifBold: 'Playfair Display Bold',
  
  // Sans-serif raffiné pour le corps
  body: 'Cormorant Garamond',
  bodyMedium: 'Cormorant Garamond Medium',
  
  // Mono pour les prix/références
  mono: 'Courier Prime',
  
  // Tailles
  size: {
    xs: 11,
    sm: 13,
    md: 15,
    lg: 17,
    xl: 20,
    xxl: 24,
    xxxl: 32,
    display: 42,
  },
  
  // Espacements
  letterSpacing: {
    tight: -0.5,
    normal: 0,
    wide: 1.5,
    wider: 3,
  },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
};

export const BorderRadius = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 20,
  full: 999,
};

export const Shadows = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  button: {
    shadowColor: Colors.burgundy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
  },
  gold: {
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
};
