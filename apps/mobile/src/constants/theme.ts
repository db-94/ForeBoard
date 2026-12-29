import { useColorScheme } from 'react-native';

export const Colors = {
  light: {
    text: '#14201A',
    textSecondary: '#5A675F',
    background: '#F6F8F5',
    card: '#FFFFFF',
    border: '#D9E0DA',
    accent: '#1E6B45',
    onAccent: '#FFFFFF',
    danger: '#B3261E',
  },
  dark: {
    text: '#EEF3EF',
    textSecondary: '#A3B0A8',
    background: '#0E1511',
    card: '#18221C',
    border: '#2C3931',
    accent: '#6CC799',
    onAccent: '#06180E',
    danger: '#FF8A80',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light;

export function useTheme() {
  return Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

export const Spacing = { one: 4, two: 8, three: 16, four: 24, five: 32 } as const;
export const MaxContentWidth = 640;
