import { Button, Icon } from '@lobehub/ui';
import { cssVar } from '@lobehub/ui/stylex/cssVar.stylex';
import * as stylex from '@stylexjs/stylex';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useWorkspaceAwareNavigate } from '@/features/Workspace/useWorkspaceAwareNavigate';
import { useServerConfigStore } from '@/store/serverConfig';
import { useUserStore } from '@/store/user';
import { densityTokens } from '@/styles/density.stylex';

import { SantaAvatar } from './illustrations';
import { useSantaTheme } from './theme';
import { santa } from './tokens.stylex';

// Match the Santa service's first-reservation cutoff, including the Beijing offset.
const registrationCutoff = Date.parse('2026-12-25T00:00:00+08:00');

const s = stylex.create({
  mobile: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    paddingInline: densityTokens['--lobe-density-content-gap'],
    paddingBlock: 4,
  },
  entry: {
    display: 'inline-flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 4,
    height: 'auto',
    minHeight: 44,
    minWidth: 0,
    maxWidth: '100%',
    paddingInline: 12,
    paddingBlock: 7,
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: cssVar.borderRadiusLG,
    borderColor: {
      'default': `color-mix(in srgb, ${santa.spruce} 24%, transparent)`,
      ':hover': `color-mix(in srgb, ${santa.spruce} 48%, transparent)`,
    },
    backgroundColor: {
      'default': `color-mix(in srgb, ${santa.spruce} 8%, ${cssVar.colorBgContainer})`,
      ':hover': `color-mix(in srgb, ${santa.spruce} 14%, ${cssVar.colorBgContainer})`,
      ':active': `color-mix(in srgb, ${santa.spruce} 20%, ${cssVar.colorBgContainer})`,
    },
    outlineColor: santa.pine,
    outlineOffset: 2,
    outlineStyle: { ':focus-visible': 'solid' },
    outlineWidth: 2,
    transitionProperty: {
      'default': 'background-color, border-color',
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    transitionDuration: '160ms',
  },
  title: {
    flexBasis: 0,
    flexGrow: 1,
    // Beside a portrait in a narrow window the action can move below the
    // title. Keep enough room to read the title in short horizontal lines.
    minWidth: 'min(100%, 5em)',
    fontSize: 14,
    fontWeight: 500,
    color: cssVar.colorText,
    lineHeight: 1.4,
    textAlign: 'center',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    textWrap: 'balance',
  },
  mobileTitle: { textAlign: 'start' },
  action: {
    display: 'inline-flex',
    alignItems: 'center',
    flexShrink: 0,
    gap: 2,
    color: santa.pine,
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  chat: { marginInlineStart: 4 },
  arrow: { transform: { ':dir(rtl)': 'scaleX(-1)' } },
});

function SantaInvitation({ live, mobile }: { live: boolean; mobile: boolean }) {
  const theme = useSantaTheme();
  const navigate = useWorkspaceAwareNavigate();
  const { t } = useTranslation('home');
  return (
    <Button
      {...stylex.props(theme, s.entry)}
      type="text"
      onClick={() => navigate('/agent/santa-2026')}
    >
      <SantaAvatar size={28} />
      <span {...stylex.props(s.title, mobile && s.mobileTitle)}>
        {live ? t('santa.entry') : t('santa.archive')}
      </span>
      <span {...stylex.props(s.action, live && s.chat)}>
        {live && t('santa.entryAction')}
        <Icon {...stylex.props(s.arrow)} aria-hidden icon={ChevronRight} />
      </span>
    </Button>
  );
}

export function useSantaHomeEntry(placement: 'desktop' | 'mobile' = 'desktop') {
  const mode = useServerConfigStore((s) => s.serverConfig.santaMode);
  const eligible = useUserStore(({ isSignedIn, user, userState }) => {
    if (!isSignedIn || !user?.id || userState?.userId !== user.id) return false;
    const createdAt = userState.createdAt;
    return (
      typeof createdAt === 'number' && Number.isFinite(createdAt) && createdAt < registrationCutoff
    );
  });
  if (!mode || !eligible) return null;
  return {
    entry: <SantaInvitation live={mode === 'live'} mobile={placement === 'mobile'} />,
    mode,
  };
}

// Mobile Home has a shortcut row instead of the desktop portrait.
export default function SantaEntry() {
  const invitation = useSantaHomeEntry('mobile');
  return invitation && <div {...stylex.props(s.mobile)}>{invitation.entry}</div>;
}
