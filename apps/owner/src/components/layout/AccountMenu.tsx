import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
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
 * Phones and tablets: the account in the top bar. The person's initial opens a menu with
 * profile, light or dark mode, sound, notifications, installing the app and signing out.
 * (Desktop has its own account menu in the top bar.)
 */
export const AccountMenu: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useThemeStore();
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [muted, setMuted] = useSoundMuted();
  const wrapRef = useRef<HTMLDivElement>(null);
  const row =
    'w-full flex items-center gap-3 px-3 min-h-11 rounded-[8px] text-sm font-medium text-text hover:bg-surface-2 transition-colors cursor-pointer text-left';
  const initial = user?.name ? user.name.charAt(0).toUpperCase() : 'U';

  // Closes on a tap outside or Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer hover:bg-surface-2"
      >
        <span className="w-8 h-8 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-sm border border-primary/20">
          {initial}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="fixed left-3 right-3 top-[3.75rem] sm:left-auto sm:right-4 sm:w-80 rounded-2xl border border-border bg-surface shadow-2xl p-2 space-y-0.5 z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto"
        >
          <div className="flex items-center gap-3 px-3 py-2.5 mb-1 border-b border-border">
            <div className="w-10 h-10 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-sm shrink-0 border border-primary/20">
              {initial}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-text truncate">{user?.name || 'Store Owner'}</div>
              <div className="text-[11px] text-muted truncate">{user?.email || ''}</div>
            </div>
          </div>

      <button type="button" className={row} onClick={() => {
          setOpen(false);
          setProfileOpen(true);
        }}>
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
          setOpen(false);
          logout();
          navigate(ROUTES.AUTH.LOGIN);
        }}
      >
        <LogOut size={18} className="shrink-0" />
        <span>Sign out</span>
      </button>

        </div>
      )}

      {/* Rendered at page level: the top bar's blur would otherwise squeeze a full-screen pop-up */}
      {createPortal(<ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />, document.body)}
    </div>
  );
};
