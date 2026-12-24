import { useThemeMode } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';

import { santa } from './tokens.stylex';

// lobe-design-ignore-file LOBE-RAW-COLOR: night values of the campaign palette defined in tokens.stylex.ts.

// Night cards: the app's dark mode follows the user's theme setting, not the OS.
const night = stylex.createTheme(santa, {
  cookie: '#66432E',
  cookieInk: '#FFF9EF',
  reindeer: '#603630',
  reindeerInk: '#FFF9EF',
  riddle: '#50493D',
  riddleInk: '#FFF9EF',
  elf: '#51412F',
  elfInk: '#FFF9EF',
  heart: '#324C40',
  heartInk: '#FFF9EF',
  direct: '#6A3932',
  directInk: '#FFF9EF',
  treeFilter: 'brightness(1.26)',
  artFilter: 'brightness(1.12)',
  reindeerFilter: 'brightness(1.38) saturate(.84)',
  button: '#AB2129',
  buttonHover: '#951B22',
  guest: '#1F4234',
  paper: '#272522',
  sheet: '#34312E',
  ink: '#F3E7D6',
  red: '#FF9994',
  pine: '#A2DCB2',
  spruce: '#409664',
  spruceShade: '#256D49',
  berry: '#D74342',
  gold: '#F3B942',
  candle: '#FFE4A1',
  fur: '#F4EEE4',
  line: 'rgba(243, 231, 214, 0.14)',
});

export const useSantaTheme = () => {
  const { isDarkMode } = useThemeMode();
  return isDarkMode ? night : null;
};
