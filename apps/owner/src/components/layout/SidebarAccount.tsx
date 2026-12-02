import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Moon, Sun, User as UserIcon, Volume2, VolumeX } from 'lucide-react';
import { useSoundMuted } from '../../hooks/useSoundMuted';
import { playOrderChimeOnce } from '../../lib/audioAlert';
import { useAuthStore } from '../../store/useAuthStore';
import { useThemeStore } from '../../store/useThemeStore';
import { InstallAppButton } from '../common/InstallAppButton';
import { PushToggle } from './PushToggle';
import { ProfileModal } from './ProfileModal';
import { ROUTES } from '../../constants/routes';

/**
 * Phones and tablets: the account lives at the bottom of the menu instead of the top bar,
 * with profile, light or dark mode, installing the app and signing out.
 */
export const SidebarAccount: React.FC<{ onNavigate: () => void }> = ({ onNavigate }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useThemeStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const [muted, setMuted] = useSoundMuted();
  const row =
    'w-full flex items-center gap-3 px-3 min-h-11 rounded-[8px] text-sm font-medium text-text hover:bg-surface-2 transition-colors cursor-pointer text-left';

  return (
    <div className="lg:hidden -mx-3 border-t border-border px-3 pt-3 space-y-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-3 px-2 pb-2">
        <div className="w-10 h-10 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-sm shrink-0 border border-primary/20">
          {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-text truncate">{user?.name || 'Store Owner'}</div>
          <div className="text-[11px] text-muted truncate">{user?.email || ''}</div>
        </div>
      </div>

      <button type="button" className={row} onClick={() => setProfileOpen(true)}>
        <UserIcon size={18} className="text-primary shrink-0" />
        <span>My profile</span>
      </button>

      <button
        type="button"
        className={row}
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {theme === 'dark' ? <Sun size={18} className="text-primary shrink-0" /> : <Moon size={18} className="text-primary shrink-0" />}
        <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>

      {/* New-order sound (it used to be in the top bar) */}
      <button
        type="button"
        role="switch"
        aria-checked={!muted}
        aria-label="Sound for new orders"
        className={row}
        onClick={() => {
          const next = !muted;
          setMuted(next);
          if (!next) playOrderChimeOnce();
        }}
      >
        {muted ? <VolumeX size={18} className="text-muted shrink-0" /> : <Volume2 size={18} className="text-primary shrink-0" />}
        <span className="flex-1">Sound</span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${muted ? 'bg-neutral-300 dark:bg-neutral-700' : 'bg-emerald-600'}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${muted ? '' : 'translate-x-5'}`}
          />
        </span>
      </button>

      <PushToggle className="px-3 min-h-11 rounded-[8px] text-sm font-medium text-text hover:bg-surface-2 transition-colors" />

      <InstallAppButton variant="menu" />

      <button
        type="button"
        className={`${row} text-danger hover:bg-danger/10`}
        onClick={() => {
          onNavigate();
          logout();
          navigate(ROUTES.AUTH.LOGIN);
        }}
      >
        <LogOut size={18} className="shrink-0" />
        <span>Sign out</span>
      </button>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
};
