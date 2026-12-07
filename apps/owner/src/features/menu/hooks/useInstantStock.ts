import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { branchProductsApi } from '../../branches/api/branchProductsApi';
import { toast, useToastStore } from '../../../components/ui';
import type { Product } from '../api/menu-api';

interface DishRef {
  id: string;
  name: string;
  /** " at Anna Nagar", or "" for every outlet */
  where: string;
}

interface Saving {
  dish: DishRef;
  wanted: boolean;
  branchIds: string[];
  /** What the server had before the first tap */
  before: boolean;
  running: boolean;
}

/**
 * Sold out / available that answers the tap at once.
 * - The screen changes immediately; saving happens in the background.
 * - Taps while saving are never blocked: the last one wins, and only what is needed is sent.
 * - A reload of the list in between never flips the switch back.
 * - One message when it settles (with Undo), none if it ends where it started.
 */
export function useInstantStock(restaurantId: string | undefined) {
  const queryClient = useQueryClient();
  const saving = useRef(new Map<string, Saving>());
  const productsKey = ['products', restaurantId];

  // What the screen shows until the server's fresh list has arrived (survives any reload in between)
  const [overrides, setOverrides] = useState<Record<string, { value: boolean; branchIds: string[] }>>({});
  const showInList = (productId: string, branchIds: string[], value: boolean) =>
    setOverrides((prev) => ({ ...prev, [productId]: { value, branchIds } }));
  const dropOverride = (productId: string) =>
    setOverrides((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });

  /** The list with the latest taps applied */
  const applyTaps = useCallback(
    (products: Product[]) =>
      Object.keys(overrides).length === 0
        ? products
        : products.map((p) => {
            const o = overrides[p.id];
            if (!o) return p;
            const rows = [...(p.branchProducts || [])];
            for (const branchId of o.branchIds) {
              const i = rows.findIndex((r) => r.branchId === branchId);
              if (i >= 0) rows[i] = { ...rows[i], isAvailable: o.value };
              else rows.push({ id: `tmp-${branchId}`, branchId, productId: p.id, isAvailable: o.value, isEnabled: true, priceOverride: null });
            }
            return { ...p, branchProducts: rows };
          }),
    [overrides],
  );

  const run = async (entry: Saving) => {
    entry.running = true;
    let saved: boolean | null = null;
    // Outlets already saved with the value in `saved`
    let savedAt = new Set<string>();
    // Repeat until the newest value is saved at every outlet of the newest tap (a tap while
    // saving can change the value, the outlets, or both)
    const done = () => saved === entry.wanted && entry.branchIds.every((b) => savedAt.has(b));
    try {
      while (!done()) {
        const value: boolean = entry.wanted;
        const ids = [...entry.branchIds];
        const todo = saved === value ? ids.filter((b) => !savedAt.has(b)) : ids;
        await Promise.all(todo.map((b) => branchProductsApi.updateOverride(b, entry.dish.id, { isAvailable: value })));
        savedAt = saved === value ? new Set([...savedAt, ...todo]) : new Set(todo);
        saved = value;
      }
    } catch (err: any) {
      saving.current.delete(entry.dish.id);
      toast.error(err?.message || 'Could not change the stock. Please try again.');
      await queryClient.invalidateQueries({ queryKey: productsKey }).catch(() => undefined);
      if (!saving.current.has(entry.dish.id)) dropOverride(entry.dish.id);
      return;
    }
    saving.current.delete(entry.dish.id);

    // Other screens (outlet table, storefront menu) catch up
    void queryClient.invalidateQueries({ queryKey: ['restaurant-matrix', restaurantId] });
    void queryClient.invalidateQueries({ queryKey: ['branch-menu'] });
    // The list reloads; the tapped value stays on screen until the fresh list is here
    void queryClient
      .invalidateQueries({ queryKey: productsKey })
      .catch(() => undefined)
      .then(() => {
        if (!saving.current.has(entry.dish.id)) dropOverride(entry.dish.id);
      });

    if (saved === entry.before) {
      useToastStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.key !== `stock-${entry.dish.id}`) }));
      return;
    }
    const { dish, branchIds } = entry;
    const now = saved as boolean;
    useToastStore.getState().addToast({
      key: `stock-${dish.id}`,
      type: 'success',
      title: now ? 'Available' : 'Sold out',
      message: `${dish.name} is ${now ? 'available again' : 'marked sold out'}${dish.where}.`,
      duration: 6000,
      action: { label: 'Undo', onClick: () => setStock(dish, branchIds, !now, now) },
    });
  };

  /** `current` is what the switch shows right now */
  const setStock = (dish: DishRef, branchIds: string[], wanted: boolean, current: boolean) => {
    if (!branchIds.length) return;
    showInList(dish.id, branchIds, wanted);
    const existing = saving.current.get(dish.id);
    if (existing) {
      existing.wanted = wanted;
      existing.branchIds = branchIds;
      existing.dish = dish;
      return; // the running save picks up the newest choice
    }
    const entry: Saving = { dish, wanted, branchIds, before: current, running: false };
    saving.current.set(dish.id, entry);
    void run(entry);
  };

  return { setStock, applyTaps };
}
