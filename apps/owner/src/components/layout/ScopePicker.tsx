import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Store, UtensilsCrossed } from 'lucide-react';
import { useScope } from '../../hooks/useScope';

/**
 * The restaurant and outlet every page shows, in the top bar.
 * Phones and tablets: an icon that opens a list. Desktop: two small dropdowns.
 * Hidden when there is nothing to choose (one restaurant with one outlet).
 */
export const ScopePicker: React.FC<{ variant: 'icon' | 'inline' }> = ({ variant }) => {
  const scope = useScope();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // A dropdown: closes on a tap outside it or Escape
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
  const { hasRestaurantChoice, hasOutletChoice } = scope;
  if (!hasRestaurantChoice && !hasOutletChoice) return null;

  const outletName = scope.branch ? scope.branch.name : 'All outlets';
  const summary = [hasRestaurantChoice ? scope.restaurant?.name : null, hasOutletChoice ? outletName : null]
    .filter(Boolean)
    .join(' · ');

  if (variant === 'inline') {
    const select =
      'h-9 pl-8 pr-8 rounded-[8px] border border-border bg-surface text-xs font-semibold text-text appearance-none cursor-pointer max-w-[200px] truncate focus:outline-none focus:border-primary';
    return (
      <div className="flex items-center gap-2">
        {hasRestaurantChoice && (
          <label className="relative">
            <UtensilsCrossed size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
            <select
              aria-label="Restaurant"
              value={scope.restaurantId}
              onChange={(e) => scope.setRestaurantId(e.target.value)}
              className={select}
            >
              {scope.restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          </label>
        )}
        {hasOutletChoice && (
          <label className="relative">
            <Store size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none" />
            <select
              aria-label="Outlet"
              value={scope.branchId}
              onChange={(e) => scope.setBranchId(e.target.value)}
              className={select}
            >
              <option value="ALL">All outlets ({scope.outlets.length})</option>
              {scope.outlets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          </label>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Showing ${summary}. Change restaurant or outlet`}
        title={summary}
        className="relative w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
      >
        <Store size={19} />
        {scope.branch && <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-primary" aria-hidden="true" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Show data for"
          className="fixed left-3 right-3 top-[3.75rem] sm:left-auto sm:right-4 sm:w-80 rounded-2xl border border-border bg-surface shadow-2xl p-3 space-y-3 z-50"
        >
          {hasRestaurantChoice && (
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Restaurant</span>
              <span className="relative block">
                <UtensilsCrossed size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
                <select
                  value={scope.restaurantId}
                  onChange={(e) => scope.setRestaurantId(e.target.value)}
                  className="w-full h-11 pl-9 pr-9 rounded-xl border border-border bg-surface-2 text-text font-semibold appearance-none cursor-pointer focus:outline-none focus:border-primary"
                >
                  {scope.restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              </span>
            </label>
          )}
          {scope.outlets.length > 1 && (
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Outlet</span>
              <span className="relative block">
                <Store size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none" />
                <select
                  value={scope.branchId}
                  onChange={(e) => {
                    scope.setBranchId(e.target.value);
                    setOpen(false);
                  }}
                  className="w-full h-11 pl-9 pr-9 rounded-xl border border-border bg-surface-2 text-text font-semibold appearance-none cursor-pointer focus:outline-none focus:border-primary"
                >
                  <option value="ALL">All outlets ({scope.outlets.length})</option>
                  {scope.outlets.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              </span>
            </label>
          )}
        </div>
      )}
    </div>
  );
};
