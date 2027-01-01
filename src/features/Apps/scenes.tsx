'use client';

import * as stylex from '@stylexjs/stylex';

import { APP_SHOTS } from './const';
import { styles } from './style';

export const DesktopScene = () => (
  <div className={stylex.props(styles.stage).className}>
    <img
      alt=""
      {...stylex.props(styles.desktopShot, styles.lightOnly)}
      src={APP_SHOTS.desktopLight}
    />
    <img
      alt=""
      {...stylex.props(styles.desktopShot, styles.darkOnly)}
      src={APP_SHOTS.desktopDark}
    />
  </div>
);
