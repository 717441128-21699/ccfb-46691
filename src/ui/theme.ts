export const theme = {
  bg: '#f2f4f1',
  card: '#ffffff',
  fg: '#1f2a22',
  fg2: '#5c6b60',
  fg3: '#8a978d',
  line: '#dde3dd',
  primary: '#2e7d4f',
  primaryDark: '#1f5c39',
  primarySoft: '#e3f1e8',
  danger: '#d43d2a',
  dangerSoft: '#fbe6e3',
  warn: '#e08a1e',
  warnSoft: '#fdf1df',
  blue: '#2f6f9f',
  radius: 12,
  shadow: {
    shadowColor: '#1f2a22',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  } as const,
};

export type Theme = typeof theme;
