import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * A tab kept in the address (for example ?status=READY), so reloading the page,
 * pulling down to refresh or sharing the link opens the same tab.
 * The default tab is left out of the address to keep it short.
 */
export function useUrlTab<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (value: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key) as T | null;
  const value = raw && allowed.includes(raw) ? raw : fallback;

  const setValue = useCallback(
    (next: T) => {
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === fallback) updated.delete(key);
          else updated.set(key, next);
          return updated;
        },
        // Switching tabs should not fill the back button history
        { replace: true },
      );
    },
    [key, fallback, setParams],
  );

  return [value, setValue];
}
