import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, X } from 'lucide-react';
import { AppLogo } from '../ui/AppLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { useAuthStore } from '../../store/useAuthStore';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../lib/utils';
import { SIDEBAR_NAV_GROUPS } from '../../config/navigation.config';
import { usePermissions } from '../../hooks/usePermissions';

export const Sidebar: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  branchCount?: number;
  restaurantCount?: number;
}> = ({
  isOpen,
  onClose,
  branchCount,
  restaurantCount,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPageAccess } = usePermissions();
  const user = useAuthStore((s) => s.user);
  const onProfile = location.pathname === ROUTES.PROFILE;

  // Helper to dynamically resolve badges (e.g. branchCount, restaurantCount)
  const getBadgeCount = (badgeKey?: 'restaurantCount' | 'branchCount') => {
    if (badgeKey === 'restaurantCount') return restaurantCount;
    if (badgeKey === 'branchCount') return branchCount;
    return undefined;
  };

  // Escape closes the menu on phones
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleNavigate = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-backdrop backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container (~248px width) */}
      <aside
        className={cn(
          'fixed lg:sticky top-0 left-0 z-50 h-[100dvh] w-[272px] lg:w-[248px] flex flex-col justify-between bg-surface border-r border-border transition-transform duration-200 ease-in-out',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Top: Logo on ONE line without Owner badge */}
        <div className="h-16 px-5 flex items-center justify-between gap-2 border-b border-border">
          <AppLogo size="md" />
          {/* Phones: light/dark next to the logo, then close */}
          <div className="lg:hidden flex items-center gap-1 -mr-2">
            <ThemeToggle className="w-9 h-9" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Phones: who is signed in; opens the profile page (sign out is there) */}
        <div className="lg:hidden px-3 pt-3">
          <button
            type="button"
            onClick={() => handleNavigate(ROUTES.PROFILE)}
            aria-label="My profile"
            aria-current={onProfile ? 'page' : undefined}
            className={cn(
              'w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors cursor-pointer',
              onProfile ? 'border-primary/40 bg-primary-soft' : 'border-border bg-surface-2/50 hover:bg-surface-2',
            )}
          >
            <span className="w-10 h-10 rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center font-bold text-sm shrink-0 border border-primary/20">
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-text truncate">{user?.name || 'Store Owner'}</span>
              <span className="block text-[11px] text-muted truncate">{user?.email || 'My profile'}</span>
            </span>
            <ChevronRight size={16} className="text-muted shrink-0" />
          </button>
        </div>

        {/* Navigation Groups from Centralized Config */}
        <div className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {SIDEBAR_NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => hasPageAccess(item.path));
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.groupTitle} className="space-y-1">
                <div className="px-3 pb-1 text-[11px] font-semibold tracking-[0.08em] uppercase text-muted">
                  {group.groupTitle}
                </div>

                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    location.pathname === item.path ||
                    (item.path !== '/' && location.pathname.startsWith(item.path + '/'));
                  const badgeCount = getBadgeCount(item.badgeKey);

                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => handleNavigate(item.path)}
                      className={cn(
                        'relative w-full flex items-center justify-between px-3 py-3 lg:py-2 rounded-[8px] text-sm lg:text-xs font-medium transition-colors cursor-pointer text-left',
                        isActive
                          ? 'bg-primary-soft text-primary-soft-text font-semibold pl-3.5'
                          : 'text-muted hover:text-text hover:bg-surface-2'
                      )}
                    >
                      {/* Inset left accent bar for active item */}
                      {isActive && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-primary rounded-r" />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={cn('shrink-0', isActive ? 'text-primary' : 'text-muted')}>
                          <Icon size={17} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </div>

                      {/* Pulsing Green dot for Live Orders */}
                      {item.isLive && (
                        <span className="flex items-center gap-1 shrink-0">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
                          </span>
                        </span>
                      )}

                      {/* Plain muted count for Branches / Tables */}
                      {badgeCount !== undefined && !item.isLive && (
                        <span className="text-[11px] text-muted font-normal">
                          {badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
};
