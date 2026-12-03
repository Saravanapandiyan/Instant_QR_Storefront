import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, KeyRound, LogOut, Moon, Smartphone, Sun, UserPen, Volume2, VolumeX } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useSoundMuted } from '../../hooks/useSoundMuted';
import { playOrderChimeOnce } from '../../lib/audioAlert';
import { ProfileModal } from '../../components/layout/ProfileModal';
import { MobileLoginModal } from '../../components/layout/MobileLoginModal';
import { PushToggle } from '../../components/layout/PushToggle';
import { InstallAppButton } from '../../components/common/InstallAppButton';
import { ROUTES } from '../../constants/routes';
import { DashboardLayout } from '../../components/layout/DashboardLayout';

const Switch: React.FC<{ on: boolean }> = ({ on }) => (
  <span
    aria-hidden="true"
    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
  >
    <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${on ? 'translate-x-5' : ''}`} />
  </span>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section aria-label={title}>
    <h2 className="px-1 pb-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase text-muted">{title}</h2>
    <div className="rounded-2xl border border-border bg-surface divide-y divide-border overflow-hidden">{children}</div>
  </section>
);

const row = 'w-full flex items-center gap-3 px-4 min-h-14 text-left text-sm font-medium text-text hover:bg-surface-2 transition-colors cursor-pointer';

/** The signed-in person's own page: details, password, this device's preferences and signing out */
export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useThemeStore();
  const [muted, setMuted] = useSoundMuted();
  const [editTab, setEditTab] = useState<'details' | 'security' | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const initial = user?.name ? user.name.charAt(0).toUpperCase() : 'U';
  const phone = user?.phone ? `${user.countryCode || ''} ${user.phone}`.trim() : '';

  return (
    <DashboardLayout>
    <div className="max-w-xl mx-auto space-y-5 pb-8">
      {/* Who is signed in */}
      <div className="rounded-2xl border border-border bg-surface p-4 flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-xl shrink-0 border border-primary/20">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-text break-words">{user?.name || 'Store Owner'}</p>
          <p className="text-xs text-muted break-all">{user?.email}</p>
          {phone && <p className="text-xs text-muted">{phone}</p>}
          <span className="inline-block mt-1.5 px-1.5 py-0.5 rounded-[4px] bg-primary-soft text-primary-soft-text text-[10px] font-semibold uppercase">
            {user?.role || 'Owner'}
          </span>
        </div>
      </div>

      <Section title="Account">
        <button type="button" className={row} onClick={() => setEditTab('details')}>
          <UserPen size={18} className="text-primary shrink-0" />
          <span className="flex-1">Edit details</span>
          <ChevronRight size={16} className="text-muted" />
        </button>
        <button type="button" className={row} onClick={() => setEditTab('security')}>
          <KeyRound size={18} className="text-primary shrink-0" />
          <span className="flex-1">Change password</span>
          <ChevronRight size={16} className="text-muted" />
        </button>
      </Section>

      <Section title="On this device">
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
          <span className="flex-1">Sound for new orders</span>
          <Switch on={!muted} />
        </button>
        <PushToggle className="px-4 min-h-14 text-sm font-medium text-text hover:bg-surface-2 transition-colors" />
        <button
          type="button"
          role="switch"
          aria-checked={theme === 'dark'}
          aria-label="Dark mode"
          className={row}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Moon size={18} className="text-primary shrink-0" /> : <Sun size={18} className="text-primary shrink-0" />}
          <span className="flex-1">Dark mode</span>
          <Switch on={theme === 'dark'} />
        </button>
      </Section>

      <Section title="App">
        <button type="button" className={row} onClick={() => setShareOpen(true)}>
          <Smartphone size={18} className="text-primary shrink-0" />
          <span className="flex-1">
            <span className="block">Sign in on another device</span>
            <span className="block text-xs font-normal text-muted">Shows a QR code to scan on the other phone</span>
          </span>
          <ChevronRight size={16} className="text-muted" />
        </button>
        <InstallAppButton variant="menu" className="px-4 min-h-14 rounded-none" />
      </Section>

      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <button
          type="button"
          className={`${row} text-danger hover:bg-danger/10`}
          onClick={() => {
            logout();
            navigate(ROUTES.AUTH.LOGIN);
          }}
        >
          <LogOut size={18} className="shrink-0" />
          <span className="flex-1">Sign out</span>
        </button>
      </div>

      {createPortal(
        <ProfileModal isOpen={editTab !== null} initialTab={editTab ?? 'details'} onClose={() => setEditTab(null)} />,
        document.body,
      )}
      <MobileLoginModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
    </DashboardLayout>
  );
};
