import React, { useEffect, useRef } from 'react';
import { cn } from '../../../lib/utils';

export interface SegmentedTab<T extends string> {
  id: T;
  label: string;
  /** Shorter label used on phones */
  shortLabel?: string;
  count?: number;
  /** Highlights the count, for example new orders waiting */
  alert?: boolean;
  icon?: React.ReactNode;
}

/**
 * One row of tabs. On narrow screens it scrolls sideways and keeps the selected tab in view.
 * `stretch` makes the tabs share the full width (good for two or three tabs).
 */
export function SegmentedTabs<T extends string>({
  tabs,
  active,
  onChange,
  stretch,
  className,
  ariaLabel,
}: {
  tabs: SegmentedTab<T>[];
  active: T;
  onChange: (id: T) => void;
  stretch?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [active]);

  return (
    <div
      ref={strip}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'p-0.5 md:p-1 bg-surface-2 border border-border rounded-xl md:rounded-2xl flex items-center gap-1 overflow-x-auto scrollbar-none',
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex items-center justify-center gap-1.5 px-3 min-h-9 md:min-h-10 rounded-lg md:rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer border',
              stretch ? 'flex-1' : 'lg:flex-1',
              isActive
                ? 'bg-surface text-text shadow-sm border-border'
                : 'text-muted hover:text-text hover:bg-surface/60 border-transparent',
            )}
          >
            {tab.icon}
            {tab.shortLabel ? (
              <>
                <span className="md:hidden">{tab.shortLabel}</span>
                <span className="hidden md:inline">{tab.label}</span>
              </>
            ) : (
              <span>{tab.label}</span>
            )}
            {tab.count !== undefined && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-black tracking-tight',
                  tab.alert
                    ? 'bg-primary text-white shadow-xs animate-pulse'
                    : isActive
                      ? 'bg-primary/10 text-primary'
                      : 'bg-surface border border-border/70 text-muted',
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
