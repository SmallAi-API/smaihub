import * as stylex from '@stylexjs/stylex';

// Campaign accents: flat illustrations and themed cards. The page itself keeps
// the theme background, and UI text keeps the theme's cssVar.
// lobe-design-ignore-file LOBE-RAW-COLOR: the card palette is the campaign's identity,
// defined once here with a night counterpart in theme.ts.
export const santa = stylex.defineVars({
  cookie: '#F2E1C4',
  cookieInk: '#62351E',
  reindeer: '#F0D9D4',
  reindeerInk: '#722620',
  riddle: '#E6E3D8',
  riddleInk: '#463825',
  elf: '#E2E8D3',
  elfInk: '#214730',
  heart: '#DCE8E3',
  heartInk: '#274637',
  direct: '#EBD9CE',
  directInk: '#692C24',
  treeFilter: 'none',
  artFilter: 'none',
  reindeerFilter: 'none',
  button: '#9E151C',
  buttonHover: '#851019',
  guest: '#E4F0E9',
  paper: '#F6F5F1',
  sheet: '#FFFEFB',
  ink: '#2A1A17',
  red: '#9E151C',
  pine: '#226A43',
  spruce: '#267F4F',
  spruceShade: '#155A38',
  berry: '#A51420',
  gold: '#E7A32C',
  candle: '#FFDC81',
  // Text and icons on solid red.
  fur: '#FFFCF5',
  line: 'rgba(74, 20, 24, 0.16)',
});
