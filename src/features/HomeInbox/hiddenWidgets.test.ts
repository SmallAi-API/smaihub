import { describe, expect, it } from 'vitest';

import { filterHiddenWidgetSections, hasVisibleRailWidget } from './hiddenWidgets';

const assembled = [
  { key: 'needsYou' },
  { key: 'topics-error' },
  { key: 'unread' },
  { key: 'running' },
  { key: 'news' },
];

const keysOf = (sections: { key: string }[]) => sections.map(({ key }) => key);

describe('filterHiddenWidgetSections', () => {
  it('keeps every assembled section when nothing is hidden', () => {
    expect(filterHiddenWidgetSections(assembled, [])).toEqual(assembled);
  });

  it('drops the needs-you section and its loading placeholder, but not its error banner', () => {
    const sections = [...assembled, { key: 'needsYou-error' }, { key: 'needsYou-loading' }];

    expect(keysOf(filterHiddenWidgetSections(sections, ['needsYou']))).toEqual([
      'topics-error',
      'unread',
      'running',
      'news',
      'needsYou-error',
    ]);
  });

  it('drops the briefs error banner once news is hidden alongside needs-you', () => {
    const sections = [...assembled, { key: 'needsYou-error' }];

    expect(keysOf(filterHiddenWidgetSections(sections, ['needsYou', 'news']))).toEqual([
      'topics-error',
      'unread',
      'running',
    ]);
  });

  it('keeps the topic error banner when only unread is hidden, since running shares the feed', () => {
    expect(keysOf(filterHiddenWidgetSections(assembled, ['unread']))).toEqual([
      'needsYou',
      'topics-error',
      'running',
      'news',
    ]);
  });

  it('drops the topic error banner once running is hidden alongside unread', () => {
    expect(keysOf(filterHiddenWidgetSections(assembled, ['unread', 'running']))).toEqual([
      'needsYou',
      'news',
    ]);
  });

  it('empties the inbox when every widget is hidden', () => {
    expect(
      filterHiddenWidgetSections(assembled, ['needsYou', 'unread', 'running', 'news']),
    ).toEqual([]);
  });
});

describe('hasVisibleRailWidget', () => {
  const railColumn = { hideNeedsYou: true, hideUnread: true };

  it('keeps the rail while nothing is hidden', () => {
    expect(hasVisibleRailWidget({ ...railColumn, hiddenWidgets: [] })).toBe(true);
  });

  it('keeps the rail while one of the widgets it hosts is still on', () => {
    expect(hasVisibleRailWidget({ ...railColumn, hiddenWidgets: ['running', 'news'] })).toBe(true);
  });

  it('drops the rail when every widget is off', () => {
    expect(
      hasVisibleRailWidget({
        ...railColumn,
        hiddenWidgets: ['goals', 'needsYou', 'unread', 'running', 'news', 'suggestions'],
      }),
    ).toBe(false);
  });

  it('keeps a column that hosts needs-you and unread on the same hidden set', () => {
    expect(hasVisibleRailWidget({ hiddenWidgets: ['running', 'news', 'suggestions'] })).toBe(true);
  });

  it('hides the rail when only sections in the main column remain', () => {
    expect(
      hasVisibleRailWidget({
        ...railColumn,
        hiddenWidgets: ['goals', 'running', 'news', 'suggestions'],
      }),
    ).toBe(false);
  });
});
