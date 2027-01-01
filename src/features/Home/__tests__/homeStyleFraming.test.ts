import { describe, expect, it } from 'vitest';

import { HOME_SPEECH_INLINE_QUERY, HOME_STYLE_FRAMING } from '../index';
import {
  COMPACT_PORTRAIT_SHRINK,
  getHomePortraitFrame,
  HOME_PORTRAIT_CARD_GAP,
  HOME_PORTRAIT_INSET,
  HOME_PORTRAIT_WIDTH,
} from '../portraitFraming';

/**
 * StyleX reads only values defined in the stylesheet's own file, so the home
 * page keeps copies of the portrait framing. They must not drift from the
 * source the artwork studio previews.
 */
describe('home stylesheet framing', () => {
  it('fits the animated characters at both widths and densities', () => {
    const full = getHomePortraitFrame(HOME_PORTRAIT_WIDTH);
    const compactWidth = HOME_PORTRAIT_WIDTH * COMPACT_PORTRAIT_SHRINK;
    const compact = getHomePortraitFrame(compactWidth);
    const dense = getHomePortraitFrame(compactWidth, 16);
    expect(HOME_STYLE_FRAMING).toMatchObject({
      compactPortraitOverlap: compact.overlap,
      compactPortraitScale: compact.scale,
      denseMinimalPortraitOverlap: dense.overlap,
      densePortraitOverlap: dense.overlap,
      homePortraitCardGap: HOME_PORTRAIT_CARD_GAP,
      homePortraitHeight: full.height,
      homePortraitInset: HOME_PORTRAIT_INSET,
      homePortraitOverlap: full.overlap,
      homePortraitScale: full.scale,
      homePortraitWidth: HOME_PORTRAIT_WIDTH,
      minimalPortraitOverlap: full.overlap,
    });
  });

  it('writes the speech breakpoint out as the width it is derived from', () => {
    expect(HOME_SPEECH_INLINE_QUERY).toBe(
      `@container home (min-width: ${HOME_STYLE_FRAMING.speechInlineMin}px)`,
    );
  });
});
