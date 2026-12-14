import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CHANNELS_HIDDEN_BY_DEFAULT,
  GENERATION_IN_MORE_BY_DEFAULT,
} from '@/store/global/selectors/systemStatus';

import Body from './index';

interface MockGlobalState {
  status: {
    hiddenSidebarSections?: string[];
    sidebarExpandedKeys?: string[];
    sidebarItems?: string[];
  };
  updateSystemStatus: (patch: Partial<MockGlobalState['status']>) => void;
}

interface MockNavItem {
  activeTab?: string;
  external?: boolean;
  key: string;
  popoverImageSrc?: string;
  title: string;
  url?: string;
}

const mocks = vi.hoisted(() => ({
  activeTab: 'home',
  electronOpenExternalLink: vi.fn(),
  globalState: undefined as unknown as MockGlobalState,
  isDesktop: false,
  showBillboard: false,
  navLayout: {
    bottomMenuItems: [] as MockNavItem[],
    topNavItems: [] as MockNavItem[],
  },
  updateSystemStatus: vi.fn(),
  windowOpen: vi.fn(),
}));

vi.mock('@lobehub/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const factories: ((original: typeof importOriginal) => unknown)[] = [
    async (importOriginal) => ({
      ...(await importOriginal<object>()),
      Popover: ({ children, content }: { children: React.ReactNode; content: React.ReactNode }) => (
        <div>
          {children}
          <div data-testid="popover-content">{content}</div>
        </div>
      ),
      Flexbox: ({
        children,
        gap,
        paddingInline,
      }: {
        children: React.ReactNode;
        gap?: number;
        paddingInline?: number;
      }) => (
        <div
          data-gap={gap}
          data-testid={paddingInline === undefined ? 'sidebar-sections' : 'sidebar-body'}
        >
          {children}
        </div>
      ),
    }),
    async (importOriginal) => ({
      ...(await importOriginal<object>()),
      AccordionRoot: ({
        children,
        value,
        onValueChange,
        style,
      }: {
        children: React.ReactNode;
        onValueChange?: (keys: string[]) => void;
        style?: React.CSSProperties;
        value?: string[];
      }) => (
        <div
          data-expanded-keys={JSON.stringify(value)}
          data-gap={style?.gap}
          data-testid="sidebar-accordion"
        >
          <button aria-label="collapse recents" onClick={() => onValueChange?.(['agent'])} />
          {children}
        </div>
      ),
    }),
  ];
  const merged: Record<string, unknown> = { ...actual };
  for (const factory of factories) {
    const part = (await factory(importOriginal)) as Record<string, unknown>;
    for (const [key, value] of Object.entries(part)) if (value !== actual[key]) merged[key] = value;
  }
  return merged;
});

vi.mock('react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
}));

vi.mock('@/features/NavPanel/components/NavItem', () => ({
  default: ({
    active,
    title,
    onClick,
  }: {
    active?: boolean;
    onClick?: (e: React.MouseEvent) => void;
    title: string;
  }) => (
    <div data-active={active} onClick={onClick}>
      {title}
    </div>
  ),
}));

vi.mock('@/const/version', () => ({
  get isDesktop() {
    return mocks.isDesktop;
  },
}));

vi.mock('@/services/electron/system', () => ({
  electronSystemService: {
    openExternalLink: (...args: unknown[]) => mocks.electronOpenExternalLink(...args),
  },
}));

vi.mock('@/hooks/useActiveTabKey', () => ({
  useActiveTabKey: () => mocks.activeTab,
}));

vi.mock('@/hooks/useNavLayout', () => ({
  useNavLayout: () => mocks.navLayout,
}));

vi.mock('@/utils/navigation', () => ({
  isModifierClick: () => false,
}));

vi.mock('@/features/Home/Recents', () => ({
  default: ({ itemKey }: { itemKey: string }) => <div data-testid={`sidebar-item-${itemKey}`} />,
}));

vi.mock('@/business/client/channel/ChannelList', () => ({
  default: () => <div data-testid="sidebar-channels" />,
}));

vi.mock('@/hooks/useChannelsEnabled', () => ({
  useChannelsEnabled: () => true,
}));

vi.mock('@/features/Billboard', async () => {
  const { useState } = await import('react');
  const MockBillboard = () => {
    const [visible, setVisible] = useState(true);
    return mocks.showBillboard && visible ? (
      <section aria-label="Announcement">
        News
        <button onClick={() => setVisible(false)}>Close announcement</button>
      </section>
    ) : null;
  };
  return { default: MockBillboard };
});

vi.mock('./Agent', () => ({
  default: ({ itemKey }: { itemKey: string }) => <div data-testid={`sidebar-item-${itemKey}`} />,
}));

vi.mock('./Projects', () => ({
  default: ({ itemKey }: { itemKey: string }) => <div data-testid={`sidebar-item-${itemKey}`} />,
}));

vi.mock('./MoreNavItem', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  default: ({ items, onNavigate }: { items: MockNavItem[]; onNavigate: (url: string) => void }) => (
    <div data-testid="sidebar-more">
      {items.map((item) => (
        <button key={item.key} onClick={() => onNavigate(item.url!)}>
          {item.title}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('./CustomizeSidebarModal', () => ({
  openCustomizeSidebarModal: vi.fn(),
}));

vi.mock('@/store/global', () => ({
  useGlobalStore: (selector: (state: MockGlobalState) => unknown) => selector(mocks.globalState),
}));

beforeEach(() => {
  mocks.activeTab = 'home';
  mocks.updateSystemStatus.mockReset();
  mocks.electronOpenExternalLink.mockReset();
  mocks.windowOpen.mockReset();
  mocks.isDesktop = false;
  mocks.showBillboard = false;
  mocks.navLayout = {
    bottomMenuItems: [],
    topNavItems: [],
  };
  mocks.globalState = {
    status: {
      // Channels and Generation shown: the user turned them back on after the defaults moved them.
      hiddenSidebarSections: [CHANNELS_HIDDEN_BY_DEFAULT, GENERATION_IN_MORE_BY_DEFAULT],
      sidebarExpandedKeys: ['recents', 'agent'],
      sidebarItems: ['recents', 'agent'],
    },
    updateSystemStatus: mocks.updateSystemStatus,
  };
  vi.stubGlobal('open', mocks.windowOpen);
});

afterEach(() => {
  cleanup();
});

describe('Home sidebar body', () => {
  it('places announcements immediately above pinned Generation in the continuous sidebar', () => {
    mocks.showBillboard = true;
    mocks.navLayout.bottomMenuItems = [
      { key: 'image', title: 'Generate', url: '/image' },
      { key: 'community', title: 'Community', url: '/community' },
    ];
    mocks.globalState.status.sidebarItems = ['agent', '__spacer__', 'image', 'community'];

    render(<Body />);

    const card = screen.getByRole('region', { name: 'Announcement' });
    expect(card.previousElementSibling).toContainElement(screen.getByTestId('sidebar-item-agent'));
    expect(card.nextElementSibling).toHaveAttribute('href', '/image');
    expect(card.nextElementSibling?.nextElementSibling).toHaveAttribute('href', '/community');
  });

  it('keeps announcements above the remaining bottom entries when generation is hidden', () => {
    mocks.showBillboard = true;
    mocks.navLayout.bottomMenuItems = [
      { key: 'image', title: 'Generate', url: '/image' },
      { key: 'community', title: 'Community', url: '/community' },
    ];
    mocks.globalState.status.sidebarItems = ['agent', '__spacer__', 'image', 'community'];
    mocks.globalState.status.hiddenSidebarSections = ['image'];

    render(<Body />);

    expect(screen.getByRole('region', { name: 'Announcement' }).nextElementSibling).toHaveAttribute(
      'href',
      '/community',
    );
    expect(screen.getByTestId('sidebar-more')).toHaveTextContent('Generate');
    expect(screen.queryByRole('link', { name: 'Generate' })).not.toBeInTheDocument();
  });

  it('reclaims the announcement slot when the card is dismissed', () => {
    mocks.showBillboard = true;
    mocks.navLayout.bottomMenuItems = [{ key: 'image', title: 'Generate', url: '/image' }];
    mocks.globalState.status.sidebarItems = ['agent', '__spacer__', 'image'];
    render(<Body />);

    expect(screen.getByRole('region', { name: 'Announcement' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close announcement' }));

    expect(screen.queryByRole('region', { name: 'Announcement' })).not.toBeInTheDocument();
    expect(screen.getByText('Generate').closest('a')?.previousElementSibling).toContainElement(
      screen.getByTestId('sidebar-item-agent'),
    );
  });

  it.each([false, true])('opens external links from More (desktop=%s)', (desktop) => {
    const url = 'https://docs.smai.ai/docs/smai-app';
    mocks.isDesktop = desktop;
    mocks.navLayout.bottomMenuItems = [{ external: true, key: 'docs', title: 'Docs', url }];
    mocks.globalState.status.sidebarItems = ['docs', 'agent'];
    mocks.globalState.status.hiddenSidebarSections?.push('docs');

    render(<Body />);

    fireEvent.click(screen.getByRole('button', { name: 'Docs' }));
    if (desktop) expect(mocks.electronOpenExternalLink).toHaveBeenCalledWith(url);
    else expect(mocks.windowOpen).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
  });

  it('uses persisted sidebar accordion expanded keys', () => {
    mocks.globalState.status.sidebarExpandedKeys = ['agent'];

    render(<Body />);

    expect(screen.getByTestId('sidebar-accordion')).toHaveAttribute(
      'data-expanded-keys',
      '["agent"]',
    );
  });

  it('persists sidebar accordion expanded changes', () => {
    render(<Body />);

    fireEvent.click(screen.getByRole('button', { name: 'collapse recents' }));

    expect(mocks.updateSystemStatus).toHaveBeenCalledWith({ sidebarExpandedKeys: ['agent'] });
  });

  it('renders items strictly in sidebarItems order as one continuous list', () => {
    mocks.navLayout = {
      bottomMenuItems: [
        { key: 'image', title: 'Image', url: '/image' },
        { key: 'resource', title: 'Resource', url: '/resource' },
      ],
      topNavItems: [
        { key: 'pages', title: 'Pages', url: '/page' },
        { key: 'tasks', title: 'Tasks', url: '/tasks' },
      ],
    };
    mocks.globalState.status.sidebarItems = [
      'pages',
      'recents',
      'agent',
      '__spacer__',
      'image',
      'tasks',
      'resource',
    ];

    render(<Body />);

    const children = Array.from(screen.getByTestId('sidebar-body').children);
    // A saved `__spacer__` no longer pushes the links after it to the bottom.
    expect(children).toHaveLength(6);
    expect(children[0]).toHaveTextContent('Pages');
    expect(children[1]).toContainElement(screen.getByTestId('sidebar-item-agent'));
    expect(children[1]).toContainElement(screen.getByTestId('sidebar-channels'));
    expect(children[2]).toHaveTextContent('Image');
    expect(children[3]).toHaveTextContent('Tasks');
    expect(children[4]).toHaveTextContent('Resource');
    expect(children[5]).toHaveAttribute('data-testid', 'sidebar-more');
  });

  it('keeps a top item dragged below the sections in its new position', () => {
    mocks.navLayout = {
      bottomMenuItems: [{ key: 'image', title: 'Image', url: '/image' }],
      topNavItems: [{ key: 'tasks', title: 'Tasks', url: '/tasks' }],
    };
    // User dragged `tasks` from the top section to sit after `image`.
    mocks.globalState.status.sidebarItems = ['recents', 'agent', '__spacer__', 'image', 'tasks'];

    render(<Body />);

    const children = Array.from(screen.getByTestId('sidebar-body').children);

    expect(children[0]).toContainElement(screen.getByTestId('sidebar-item-agent'));
    expect(children[0]).toContainElement(screen.getByTestId('sidebar-channels'));
    expect(children[1]).toHaveTextContent('Image');
    expect(children[2]).toHaveTextContent('Tasks');
    expect(children[3]).toHaveAttribute('data-testid', 'sidebar-more');
  });

  it('moves hidden nav links into More, placed after the last nav link', () => {
    mocks.navLayout = {
      bottomMenuItems: [
        { key: 'image', title: 'Generation', url: '/image' },
        { key: 'community', title: 'Marketplace', url: '/community' },
      ],
      topNavItems: [{ key: 'tasks', title: 'Tasks', url: '/tasks' }],
    };
    mocks.globalState.status.sidebarItems = ['tasks', 'image', 'community', 'recents', 'agent'];
    mocks.globalState.status.hiddenSidebarSections = [
      CHANNELS_HIDDEN_BY_DEFAULT,
      'image',
      GENERATION_IN_MORE_BY_DEFAULT,
    ];

    render(<Body />);

    const children = Array.from(screen.getByTestId('sidebar-body').children);

    expect(children[0]).toHaveTextContent('Tasks');
    expect(children[1]).toHaveTextContent('Marketplace');
    expect(children[2]).toHaveAttribute('data-testid', 'sidebar-more');
    expect(children[2]).toHaveTextContent('Generation');
    expect(children[3]).toContainElement(screen.getByTestId('sidebar-item-agent'));
    expect(screen.queryByText('Generation', { selector: '[data-active]' })).toBeNull();
  });

  it('moves Generation into More for a layout saved before the move', () => {
    mocks.navLayout.bottomMenuItems = [{ key: 'image', title: 'Generation', url: '/image' }];
    mocks.globalState.status.sidebarItems = ['image', 'recents', 'agent'];
    mocks.globalState.status.hiddenSidebarSections = [CHANNELS_HIDDEN_BY_DEFAULT];

    render(<Body />);

    expect(screen.getByTestId('sidebar-more')).toHaveTextContent('Generation');
    expect(screen.queryByText('Generation', { selector: '[data-active]' })).toBeNull();
  });

  it('keeps Channels between adjacent sections in the same spacing group with its own accordion', () => {
    mocks.globalState.status.sidebarItems = ['agent', 'recents'];

    render(<Body />);

    const children = Array.from(screen.getByTestId('sidebar-sections').children);

    expect(children[0]).toContainElement(screen.getByTestId('sidebar-item-agent'));
    expect(children[1]).toHaveAttribute('data-testid', 'sidebar-channels');
    expect(children[2]).toContainElement(screen.getByTestId('sidebar-item-recents'));
  });

  it('leaves collapsed section headers unspaced, like nav rows', () => {
    mocks.globalState.status.sidebarExpandedKeys = [];
    mocks.globalState.status.sidebarItems = ['recents', 'agent', 'channels'];

    render(<Body />);

    // Each expanded section spaces itself (`sectionItemClassName`); a group gap would
    // also push apart collapsed headers.
    expect(screen.getByTestId('sidebar-sections')).not.toHaveAttribute('data-gap');
    expect(screen.getByTestId('sidebar-accordion')).not.toHaveAttribute('data-gap');
  });

  it('places Channels where the saved order puts them', () => {
    mocks.globalState.status.sidebarItems = ['channels', 'recents', 'agent', 'favorites'];

    render(<Body />);

    const children = Array.from(screen.getByTestId('sidebar-sections').children);

    expect(children[0]).toHaveAttribute('data-testid', 'sidebar-channels');
    expect(children[1]).toContainElement(screen.getByTestId('sidebar-item-recents'));
    expect(children[1]).toContainElement(screen.getByTestId('sidebar-item-agent'));
  });

  it('leaves Channels out by default', () => {
    mocks.globalState.status.sidebarItems = ['recents', 'agent', 'channels'];
    mocks.globalState.status.hiddenSidebarSections = [];

    render(<Body />);

    expect(screen.queryByTestId('sidebar-channels')).toBeNull();
    expect(screen.getByTestId('sidebar-item-agent')).toBeInTheDocument();
  });

  it('leaves Channels out once they are hidden', () => {
    mocks.globalState.status.sidebarItems = ['recents', 'agent', 'channels'];
    mocks.globalState.status.hiddenSidebarSections = ['channels'];

    render(<Body />);

    expect(screen.queryByTestId('sidebar-channels')).toBeNull();
    expect(screen.getByTestId('sidebar-item-agent')).toBeInTheDocument();
  });

  it('renders Projects as a collapsible section in the accordion, not a link', () => {
    mocks.navLayout.topNavItems = [
      { activeTab: 'projects', key: 'project', title: 'Projects', url: '/projects' },
    ];
    mocks.globalState.status.sidebarItems = ['recents', 'project', 'agent'];

    render(<Body />);

    const accordion = screen.getByTestId('sidebar-accordion');
    expect(within(accordion).getByTestId('sidebar-item-project')).toBeInTheDocument();
    expect(screen.queryByText('Projects')).toBeNull();
  });

  // The section is keyed `project` like the nav link, so hiding it still leaves the page in More.
  it('keeps the project list reachable from More once the section is hidden', () => {
    mocks.navLayout.topNavItems = [
      { activeTab: 'projects', key: 'project', title: 'Projects', url: '/projects' },
    ];
    mocks.globalState.status.sidebarItems = ['recents', 'project', 'agent'];
    mocks.globalState.status.hiddenSidebarSections = ['project'];

    render(<Body />);

    expect(screen.queryByTestId('sidebar-item-project')).toBeNull();
    expect(screen.getByTestId('sidebar-more')).toHaveTextContent('Projects');
  });

  it('opens external links via window.open in web mode (regression: docs link must not use SPA Link)', () => {
    mocks.navLayout = {
      bottomMenuItems: [
        {
          external: true,
          key: 'docs',
          title: 'Docs',
          url: 'https://docs.smai.ai/docs/smai-app',
        },
      ],
      topNavItems: [],
    };
    mocks.globalState.status.sidebarItems = ['docs'];

    render(<Body />);

    const docsItem = screen.getByText('Docs');
    // Must NOT be wrapped in a react-router <Link> (which renders <a href>) for external URLs.
    expect(docsItem.closest('a')).toBeNull();

    fireEvent.click(docsItem);

    expect(mocks.windowOpen).toHaveBeenCalledWith(
      'https://docs.smai.ai/docs/smai-app',
      '_blank',
      'noopener,noreferrer',
    );
    expect(mocks.electronOpenExternalLink).not.toHaveBeenCalled();
  });

  it('opens external links via Electron in desktop mode', () => {
    mocks.isDesktop = true;
    mocks.navLayout = {
      bottomMenuItems: [
        {
          external: true,
          key: 'docs',
          title: 'Docs',
          url: 'https://docs.smai.ai/docs/smai-app',
        },
      ],
      topNavItems: [],
    };
    mocks.globalState.status.sidebarItems = ['docs'];

    render(<Body />);

    fireEvent.click(screen.getByText('Docs'));

    expect(mocks.electronOpenExternalLink).toHaveBeenCalledWith(
      'https://docs.smai.ai/docs/smai-app',
    );
    expect(mocks.windowOpen).not.toHaveBeenCalled();
  });

  it('renders popover image for items with popoverImageSrc (regression: support kefu image)', () => {
    mocks.navLayout = {
      bottomMenuItems: [
        {
          key: 'support',
          popoverImageSrc: '/kefu.png',
          title: 'Support',
        },
      ],
      topNavItems: [],
    };
    mocks.globalState.status.sidebarItems = ['support'];

    render(<Body />);

    const popoverContent = screen.getByTestId('popover-content');
    const img = popoverContent.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('/kefu.png');
    expect(img?.getAttribute('alt')).toBe('Support');
  });
});
