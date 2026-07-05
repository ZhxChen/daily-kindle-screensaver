export type Theme = 'light' | 'dark';

export interface ThemeColors {
  bg: string;
  text: string;
  muted: string;
  line: string;
  highlight: string;
  highlightText: string;
  wash: string;
  dim: string;
  hair: string;
}

export const LIGHT: ThemeColors = {
  bg: '#ffffff',
  text: '#111111',
  muted: '#555555',
  line: '#111111',
  highlight: '#111111',
  highlightText: '#ffffff',
  wash: '#f1f1f1',
  dim: '#999999',
  hair: '#cfcfcf',
};

export const DARK: ThemeColors = {
  bg: '#000000',
  text: '#ffffff',
  muted: '#aaaaaa',
  line: '#ffffff',
  highlight: '#ffffff',
  highlightText: '#000000',
  wash: '#222222',
  dim: '#666666',
  hair: '#333333',
};

export function resolveTheme(isNight: boolean): ThemeColors {
  return isNight ? DARK : LIGHT;
}
