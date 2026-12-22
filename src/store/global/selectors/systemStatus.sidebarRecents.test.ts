import { describe, expect, it } from 'vitest';

import { merge } from '@/utils/merge';

import type { GlobalState } from '../initialState';
import { initialState } from '../initialState';
import {
  SIDEBAR_ACCORDION_KEYS,
  SIDEBAR_RECENTS_LAST_MARKER,
  SIDEBAR_SPACER_ID,
  systemStatusSelectors,
} from './systemStatus';

describe('sidebarItems Recents order migration', () => {
  it.each([
    ['before Projects', ['favorites', 'recents', 'project', 'agent', 'channels']],
    ['below Agents', ['favorites', 'project', 'agent', 'recents', 'channels']],
  ])('should move Recents saved %s by an earlier default to the bottom', (_, sections) => {
    const s: GlobalState = merge(initialState, {
      status: { sidebarItems: ['tasks', ...sections, SIDEBAR_SPACER_ID, 'image'] },
    });
    expect(systemStatusSelectors.sidebarItems(null)(s)).toEqual([
      'tasks',
      'goals',
      'resource',
      'skills',
      'memories',
      'community',
      'api',
      'support',
      'favorites',
      'project',
      'agent',
      'channels',
      'recents',
      SIDEBAR_SPACER_ID,
      'image',
      SIDEBAR_RECENTS_LAST_MARKER,
    ]);
  });

  it('should keep Recents where the user put it once the layout carries the marker', () => {
    // Saved after the move: Recents dragged back up by hand.
    const stored = [
      'tasks',
      'favorites',
      'recents',
      'project',
      'agent',
      'channels',
      SIDEBAR_SPACER_ID,
      SIDEBAR_RECENTS_LAST_MARKER,
    ];
    const s: GlobalState = merge(initialState, { status: { sidebarItems: stored } });
    const items = systemStatusSelectors.sidebarItems(null)(s);
    expect(items.filter((key) => SIDEBAR_ACCORDION_KEYS.has(key))).toEqual([
      'favorites',
      'recents',
      'project',
      'agent',
      'channels',
    ]);
  });

  it('should keep a hand-arranged section order and only add the marker', () => {
    const stored = ['recents', 'favorites', 'project', 'agent', 'channels', SIDEBAR_SPACER_ID];
    const s: GlobalState = merge(initialState, { status: { sidebarItems: stored } });
    const items = systemStatusSelectors.sidebarItems(null)(s);
    expect(items.filter((key) => SIDEBAR_ACCORDION_KEYS.has(key))).toEqual([
      'recents',
      'favorites',
      'project',
      'agent',
      'channels',
    ]);
    expect(items.at(-1)).toBe(SIDEBAR_RECENTS_LAST_MARKER);
  });
});
