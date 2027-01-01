// oxlint-disable-next-line stylex-migration/no-emotion-styles -- the container-query rule sizes whichever trigger is slotted into the property control, which no shared prop reaches
import { createStaticStyles } from '@lobehub/ui';
import { cssVar } from '@lobehub/ui/stylex/cssVar.stylex';
import * as stylex from '@stylexjs/stylex';

import { densityTokens } from '@/styles/density.stylex';

export const TASK_DETAIL_SIDEBAR_MIN_WIDTH = 880;

// The page's centered column when the sidebar is in: wide enough that the
// reading column beside the rail stays close to the default conversation width.
export const TASK_DETAIL_PAGE_WIDTH = 1080;

const SIDEBAR_WIDTH = 232;

const WIDE = `@container task-detail (width >= ${TASK_DETAIL_SIDEBAR_MIN_WIDTH}px)`;

// One header, two forms, chosen by the column width rather than the viewport:
// the same sections mount in the full page, the chat-side Portal and beside
// the task-agent panel. Wide columns get a Linear-style properties sidebar;
// narrow ones fold the same triggers into a pill row under the title.
export const taskDetailLayoutStyles = stylex.create({
  root: {
    containerName: 'task-detail',
    containerType: 'inline-size',
  },
  // Title, sidebar and body share one grid so the sidebar runs beside the whole
  // page: sized by the title row alone, a tall sidebar pushed the instruction
  // down and left an empty band under the title.
  grid: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'minmax(0, 1fr)',
      [WIDE]: `minmax(0, 1fr) ${SIDEBAR_WIDTH}px`,
    },
    gridTemplateRows: { default: null, [WIDE]: 'auto 1fr' },
    rowGap: densityTokens['--lobe-density-section-gap'],
    columnGap: { default: null, [WIDE]: '40px' },
    paddingBlockStart: densityTokens['--lobe-density-space3xl'],
  },
  main: {
    minWidth: 0,
  },
  // Goal and parent links share one line above the title; with neither, the
  // row collapses instead of leaving the main column's gap behind.
  meta: {
    display: { 'default': 'flex', ':empty': 'none' },
    flexWrap: 'wrap',
    rowGap: '4px',
    columnGap: '16px',
    alignItems: 'center',
    minWidth: 0,
  },
  side: {
    position: { default: null, [WIDE]: 'sticky' },
    insetBlockStart: {
      default: null,
      [WIDE]: densityTokens['--lobe-density-space3xl'],
    },
    gridColumn: { default: null, [WIDE]: '2' },
    gridRow: { default: null, [WIDE]: '1 / span 2' },
    alignSelf: { default: null, [WIDE]: 'start' },
    minWidth: 0,
    paddingBlockStart: { default: null, [WIDE]: '8px' },
  },
  // Inter-section spacing stays >= 2x intra-section spacing (A-05 / M-02).
  body: {
    minWidth: 0,
    marginBlockStart: densityTokens['--lobe-density-space2xl'],
    paddingBlockEnd: '120px',
  },
  properties: {
    display: 'flex',
    flexDirection: { default: null, [WIDE]: 'column' },
    flexWrap: { default: 'wrap', [WIDE]: 'nowrap' },
    gap: { default: '8px', [WIDE]: densityTokens['--lobe-density-space2xl'] },
    alignItems: { default: 'center', [WIDE]: 'stretch' },
    maxWidth: '100%',
  },
  // Properties, Labels and Project are titled groups in the sidebar, as in
  // Linear. The pill row has no room for titles, so there each group dissolves
  // into the row and its triggers flow as before.
  propertyGroup: {
    display: { default: 'contents', [WIDE]: 'flex' },
    flexDirection: { default: null, [WIDE]: 'column' },
    gap: { default: null, [WIDE]: '2px' },
  },
  propertyGroupTitle: {
    display: { default: 'none', [WIDE]: 'block' },
    marginBlockEnd: { default: null, [WIDE]: '4px' },
    paddingInline: { default: null, [WIDE]: '8px' },
    fontSize: { default: null, [WIDE]: '12px' },
    fontWeight: { default: null, [WIDE]: 500 },
    lineHeight: { default: null, [WIDE]: '20px' },
    color: { default: null, [WIDE]: cssVar.colorTextDescription },
  },
  // The nested density condition needs the literal WIDE key: valid-styles cannot
  // resolve a computed key whose value is an object.
  propertyItem: {
    width: { default: null, [WIDE]: '100%' },
    maxWidth: '100%',
    height: {
      'default': densityTokens['--lobe-density-icon-box'],
      '@container task-detail (width >= 880px)': {
        'default': '30px',
        ':is(html[data-density="compact"] *)': '28px',
      },
    },
    paddingInline: '8px',
    borderRadius: cssVar.borderRadius,
    fontSize: densityTokens['--lobe-density-font-size'],
    whiteSpace: 'nowrap',
    backgroundColor: { default: cssVar.colorFillTertiary, [WIDE]: 'transparent' },
    backgroundImage: 'none',
  },
  propertyIcon: {
    display: 'inline-flex',
    flex: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    width: '16px',
  },
  // Rows whose trigger is a control of its own (model select, runtime and
  // execution chips): the slot gives them the row's box, and in the sidebar the
  // trigger fills it so every row starts on the same edge.
  propertyControl: {
    display: 'flex',
    gap: '4px',
    alignItems: 'center',
    width: { default: null, [WIDE]: '100%' },
    minWidth: 0,
    maxWidth: '100%',
    minHeight: {
      'default': densityTokens['--lobe-density-icon-box'],
      '@container task-detail (width >= 880px)': {
        'default': '30px',
        ':is(html[data-density="compact"] *)': '28px',
      },
    },
    borderRadius: cssVar.borderRadius,
    backgroundColor: { default: cssVar.colorFillTertiary, [WIDE]: 'transparent' },
    backgroundImage: 'none',
  },
});

// Stays emotion: a property control's child is whichever trigger is slotted in
// (ModelSelect, HeterogeneousTaskConfig, a skeleton bar), and no shared prop
// reaches it.
export const taskDetailLayoutFallback = createStaticStyles(({ css }) => ({
  propertyControl: css`
    @container task-detail (width >= ${TASK_DETAIL_SIDEBAR_MIN_WIDTH}px) {
      /* Trigger fills the row and may shrink below its content, so a long
       * model / agent / project name ellipsizes instead of pushing the caret
       * and the label out of the rail. */
      & > * {
        flex: 1 1 0;
        min-width: 0;
        max-width: 100%;
      }
    }
  `,
}));
