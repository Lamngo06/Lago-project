export const colors = {
  // OLED Dark-First Base
  bgApp: '#06080D',
  bgSurface: '#0D111A',
  bgCard: '#131926',
  bgDock: 'rgba(12, 16, 28, 0.94)',

  // Borders
  borderSubtle: 'rgba(255, 255, 255, 0.09)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',

  // Typography
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  // Telemetry & Status Accents
  cyan: '#22D3EE',
  emerald: '#10B981',
  orange: '#FF6B2C',
  red: '#FF2E54',
  purple: '#A855F7',
  iceBlue: '#38BDF8',
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

export const speedThresholds = {
  stillMaxKmh: 3,
  ridingMinKmh: 12,
  safetyNoticeKmh: 15,
  highSpeedAlertKmh: 60,
} as const;
