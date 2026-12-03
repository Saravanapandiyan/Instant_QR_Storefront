import React, { startTransition, useEffect, useState } from 'react';
import { cn } from '../../../lib/utils';

interface StockControlProps {
  dishName: string;
  /** What the list says (the server, or a tap that is still being saved) */
  available: boolean;
  canToggle: boolean;
  /** " · Anna Nagar" or " · 1 of 2 outlets" after Available / Sold out on phones */
  note?: string;
  /** Tooltip of the switch */
  title: string;
  /** Called after the switch has already moved on screen */
  onChange: (next: boolean, current: boolean) => void;
  /** Lets a tap on the whole row use this same switch */
  registerToggle?: (toggle: () => void) => void;
  /** Shown between the phone label and the switch (outlet dots and price on larger screens) */
  children?: React.ReactNode;
}

/**
 * The sold out / available switch of one dish. It owns what it shows, so a tap moves it at once:
 * only this small part redraws first, and the rest of the menu (and saving) follows in the background.
 */
export const StockControl: React.FC<StockControlProps> = ({
  dishName,
  available,
  canToggle,
  note,
  title,
  onChange,
  registerToggle,
  children,
}) => {
  const [shown, setShown] = useState<boolean | null>(null);
  const value = shown ?? available;

  // Once the list has caught up, follow it again
  useEffect(() => {
    if (shown !== null && shown === available) setShown(null);
  }, [available, shown]);

  const toggle = () => {
    if (!canToggle) return;
    const next = !value;
    setShown(next); // paints straight away
    startTransition(() => onChange(next, value)); // the big list redraw can wait
  };
  registerToggle?.(toggle);

  return (
    <>
      <span
        className={cn(
          'md:hidden flex-1 min-w-0 text-xs font-semibold truncate',
          value ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
        )}
      >
        {value ? 'Available' : 'Sold out'}
        {note && <span className="font-normal text-muted">{note}</span>}
      </span>

      {children}

      <button
        type="button"
        disabled={!canToggle}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        role="switch"
        aria-checked={value}
        aria-label={`${dishName} available`}
        className={cn(
          'relative inline-flex h-7 w-12 md:h-5 md:w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 ease-out focus:outline-none',
          canToggle ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
          value ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700',
        )}
        title={title}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-6 w-6 md:h-4 md:w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-150 ease-out',
            value ? 'translate-x-5 md:translate-x-4' : 'translate-x-0',
          )}
        />
      </button>
    </>
  );
};
