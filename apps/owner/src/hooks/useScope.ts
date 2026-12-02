import { useMemo } from 'react';
import { useRestaurants } from '../features/restaurants/hooks/useRestaurants';
import { useBranches } from '../features/branches/hooks/useBranches';
import { useActiveStore } from '../store/useActiveStore';
import { usePermissions } from './usePermissions';

/**
 * The restaurant and outlet the owner is working on, shared by every page.
 * Chosen once in the top bar (phones: an icon that opens a list), remembered between visits.
 *
 * - `restaurantId` is always a real restaurant (the first one when nothing was chosen).
 * - `branchId` is 'ALL' or one outlet of that restaurant the user may see.
 * - `outlets` are the outlets of the restaurant the user may see, oldest first.
 * - The pickers only make sense when `hasRestaurantChoice` / `hasOutletChoice` is true.
 */
export function useScope() {
  const { restaurants, isLoading: isRestaurantsLoading } = useRestaurants();
  const { branches, isLoading: isBranchesLoading } = useBranches();
  const { isBranchAllowed } = usePermissions();
  const activeRestaurantId = useActiveStore((s) => s.activeRestaurantId);
  const activeBranchId = useActiveStore((s) => s.activeBranchId);
  const setActiveRestaurantId = useActiveStore((s) => s.setActiveRestaurantId);
  const setActiveBranchId = useActiveStore((s) => s.setActiveBranchId);

  const restaurant = restaurants.find((r) => r.id === activeRestaurantId) || restaurants[0] || null;
  const restaurantId = restaurant?.id || '';

  const outlets = useMemo(
    () =>
      branches
        .filter((b) => b.restaurantId === restaurantId && isBranchAllowed(b.id))
        .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branches, restaurantId],
  );

  const branch = outlets.find((b) => b.id === activeBranchId) || null;
  const branchId: string = branch ? branch.id : 'ALL';

  return {
    restaurants,
    restaurant,
    restaurantId,
    outlets,
    branch,
    branchId,
    isLoading: isRestaurantsLoading || isBranchesLoading,
    hasRestaurantChoice: restaurants.length > 1,
    hasOutletChoice: outlets.length > 1,
    /** Switching restaurant goes back to all of its outlets */
    setRestaurantId: (id: string) => {
      if (id === restaurantId) return;
      setActiveRestaurantId(id);
      setActiveBranchId(null);
    },
    setBranchId: (id: string) => setActiveBranchId(id === 'ALL' ? null : id),
  };
}
