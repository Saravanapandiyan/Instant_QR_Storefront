import { create } from 'zustand';
import type { StorefrontItem, CartItem } from '../types/storefront.ts';

/** Limits the API enforces on one order */
export const MAX_QTY_PER_LINE = 99;
export const MAX_CART_LINES = 100;

export interface RemovedCartLine {
  name: string;
  reason: 'sold-out' | 'not-on-menu';
}

const clampQty = (q: number) => Math.max(0, Math.min(MAX_QTY_PER_LINE, Math.floor(q)));

/**
 * The cart only remembers which dishes, how many and the notes. Prices, names and availability
 * are always read from the menu currently loaded (see StorefrontPage), never from when a dish was added.
 */
interface CartState {
  items: CartItem[];
  /** Branch the cart belongs to (its id); a cart never follows the customer to another branch */
  branchKey: string | null;
  bindToBranch: (branchKey: string) => void;
  /** Drops lines that are sold out or gone from the menu; returns what was dropped */
  reconcileWithMenu: (menuItems: StorefrontItem[]) => RemovedCartLine[];
  addItem: (item: StorefrontItem) => void;
  addItemWithDetails: (item: StorefrontItem, quantity: number, notes?: string) => void;
  updateItemNotes: (itemId: string, notes: string) => void;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, delta: number) => void;
  clearCart: () => void;
  getItemQuantity: (itemId: string) => number;
  getItemNotes: (itemId: string) => string;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  branchKey: null,

  bindToBranch: (branchKey) => {
    if (get().branchKey === branchKey) return;
    set({ branchKey, items: [] });
  },

  reconcileWithMenu: (menuItems) => {
    const byId = new Map(menuItems.map((m) => [m.id, m]));
    const removed: RemovedCartLine[] = [];
    const kept: CartItem[] = [];
    for (const ci of get().items) {
      const fresh = byId.get(ci.item.id);
      if (!fresh || fresh.isEnabled === false) {
        removed.push({ name: fresh?.name || ci.item.name, reason: 'not-on-menu' });
      } else if (!fresh.isAvailable) {
        removed.push({ name: fresh.name, reason: 'sold-out' });
      } else {
        kept.push(fresh === ci.item ? ci : { ...ci, item: fresh });
      }
    }
    const changed = removed.length > 0 || kept.some((ci, i) => ci !== get().items[i]);
    if (changed) set({ items: kept });
    return removed;
  },

  addItem: (item) => {
    // If not available (Sold Out), do not allow adding
    if (!item.isAvailable) return;

    set((state) => {
      const existingIndex = state.items.findIndex((ci) => ci.item.id === item.id);
      if (existingIndex > -1) {
        const updated = [...state.items];
        const current = updated[existingIndex];
        updated[existingIndex] = { ...current, quantity: clampQty(current.quantity + 1) };
        return { items: updated };
      }
      if (state.items.length >= MAX_CART_LINES) return state;
      return { items: [...state.items, { item, quantity: 1 }] };
    });
  },

  addItemWithDetails: (item, quantity, notes = '') => {
    const qty = clampQty(quantity);
    if (!item.isAvailable || qty <= 0) return;

    set((state) => {
      const existingIndex = state.items.findIndex((ci) => ci.item.id === item.id);
      if (existingIndex > -1) {
        const updated = [...state.items];
        updated[existingIndex] = {
          ...updated[existingIndex],
          item,
          quantity: qty,
          notes: notes.trim(),
        };
        return { items: updated };
      }
      if (state.items.length >= MAX_CART_LINES) return state;
      return {
        items: [...state.items, { item, quantity: qty, notes: notes.trim() }],
      };
    });
  },

  updateItemNotes: (itemId, notes) => {
    set((state) => ({
      items: state.items.map((ci) =>
        ci.item.id === itemId ? { ...ci, notes: notes.trim() } : ci
      ),
    }));
  },

  removeItem: (itemId) => {
    set((state) => ({
      items: state.items.filter((ci) => ci.item.id !== itemId),
    }));
  },

  updateQuantity: (itemId, delta) => {
    set((state) => {
      const updated = state.items
        .map((ci) => {
          if (ci.item.id === itemId) {
            const newQty = Math.min(MAX_QTY_PER_LINE, ci.quantity + delta);
            return newQty > 0 ? { ...ci, quantity: newQty } : null;
          }
          return ci;
        })
        .filter(Boolean) as CartItem[];

      return { items: updated };
    });
  },

  clearCart: () => set({ items: [] }),

  getItemQuantity: (itemId) => {
    const found = get().items.find((ci) => ci.item.id === itemId);
    return found ? found.quantity : 0;
  },

  getItemNotes: (itemId) => {
    const found = get().items.find((ci) => ci.item.id === itemId);
    return found?.notes || '';
  },
}));
