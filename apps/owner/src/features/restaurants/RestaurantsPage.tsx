import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Utensils,
  Plus,
  Trash2,
  Pencil,
  Copy,
  Check,
  QrCode,
  ExternalLink,
  MoreHorizontal,
  Layers,
  AlertCircle,
  RefreshCw,
  X,
  Palette,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button, ConfirmModal, Sheet, toast } from '../../components/ui';
import { useRestaurants } from './hooks/useRestaurants';
import { useBranches } from '../branches/hooks/useBranches';
import { useActiveStore } from '../../store/useActiveStore';
import { RestaurantModal } from './components/RestaurantModal';
import { BranchModal } from '../branches/components/BranchModal';
import { InstagramQRModal } from '../branches/components/InstagramQRModal';
import { getMediaUrl, cn } from '../../lib/utils';
import { useEncryptedBranchTokens } from '../../lib/urls';
import { ROUTES } from '../../constants/routes';
import { useAuthStore } from '../../store/useAuthStore';
import type { Restaurant, Branch, CreateBranchInput } from '@instant-qr/shared-types';

export const RestaurantsPage: React.FC = () => {
  const navigate = useNavigate();
  const { setActiveRestaurantId, setActiveBranchId } = useActiveStore();

  const {
    restaurants,
    isLoading,
    isError,
    error,
    createRestaurant,
    updateRestaurant,
    deleteRestaurant,
    isDeleting: isDeletingRestaurant,
  } = useRestaurants();

  const {
    createBranch,
    updateBranch,
    deleteBranch,
    isDeleting: isDeletingBranch,
  } = useBranches();

  // Modals state
  const [isRestaurantModalOpen, setIsRestaurantModalOpen] = useState(false);
  const [editingRestaurant, setEditingRestaurant] = useState<Restaurant | null>(null);
  const [deletingRestaurant, setDeletingRestaurant] = useState<Restaurant | null>(null);

  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null);
  const [targetRestaurantIdForNewBranch, setTargetRestaurantIdForNewBranch] = useState<string | null>(null);

  // QR Modal & copy link state
  const [qrModalBranch, setQrModalBranch] = useState<Branch | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // What this user may do per restaurant. Owners do everything. Staff with the Restaurants page see
  // it; "Edit restaurant" lets them change details, logo and theme. Only the owner adds or deletes.
  const userId = useAuthStore((state) => state.user?.id);
  const rights = (r: Restaurant) => {
    const own = r.ownerId === userId;
    const p: any = (r as any)._staffPermissions || {};
    return {
      edit: own || Boolean(p.restaurants?.edit),
      theme: own || Boolean(p.restaurants?.edit || p.branches?.edit),
      delete: own,
      editBranch: own || Boolean(p.branches?.edit),
      deleteBranch: own || Boolean(p.branches?.delete),
      menu: own || Boolean(typeof p.pages?.menu === 'boolean' ? p.pages.menu : p.menu?.view),
    };
  };
  // Staff-only accounts don't add restaurants (a new one would belong to them, not the owner)
  const canAddRestaurant = restaurants.length === 0 || restaurants.some((r) => r.ownerId === userId);

  const allBranchSlugs = restaurants.flatMap((r) => (r.branches || []).map((b) => b.slug));
  const { getBranchStorefrontHref, getBranchDisplayPath } = useEncryptedBranchTokens(allBranchSlugs);

  // Dropdown popover menu state
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActiveMenuId(null);
      }
    };
    if (activeMenuId) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeMenuId]);

  // Aggregated totals
  const totalBranches = restaurants.reduce(
    (acc, r) => acc + (r.branches?.length ?? r._count?.branches ?? 0),
    0,
  );
  const totalDishes = restaurants.reduce(
    (acc, r) => acc + (r._count?.products ?? 0),
    0,
  );

  // Tile palette generator
  const getTileColor = (name: string, index: number) => {
    const lower = (name || '').toLowerCase();
    if (lower.includes('non-veg') || lower.includes('non veg')) return 'bg-[#8f241e] text-white';
    if (lower.includes('veg')) return 'bg-[#d97706] text-white';
    const palette = [
      'bg-[#8f241e] text-white',
      'bg-[#d97706] text-white',
      'bg-[#1e3a8a] text-white',
      'bg-[#064e3b] text-white',
      'bg-[#581c87] text-white',
      'bg-[#831843] text-white',
    ];
    return palette[index % palette.length];
  };

  // Handlers for Restaurant Concept
  const handleOpenCreateRestaurant = () => {
    setEditingRestaurant(null);
    setIsRestaurantModalOpen(true);
  };

  const handleOpenEditRestaurant = (restaurant: Restaurant) => {
    setActiveMenuId(null);
    setEditingRestaurant(restaurant);
    setIsRestaurantModalOpen(true);
  };

  const handleOpenCustomizeTheme = (restaurant: Restaurant) => {
    setActiveMenuId(null);
    navigate(`/restaurants/${restaurant.id}/theme`);
  };

  const handleSaveRestaurant = async (formData: FormData) => {
    if (editingRestaurant) {
      await updateRestaurant({ id: editingRestaurant.id, data: formData });
    } else {
      const created = await createRestaurant(formData);
      if (created?.id) {
        setActiveRestaurantId(created.id);
      }
    }
  };

  const handleConfirmDeleteRestaurant = async () => {
    if (!deletingRestaurant) return;
    try {
      await deleteRestaurant(deletingRestaurant.id);
      setDeletingRestaurant(null);
    } catch {
      // Error toast already triggered
    }
  };

  // Phones: one menu of actions for a restaurant or a branch
  const [phoneActions, setPhoneActions] = useState<
    { kind: 'restaurant'; restaurant: Restaurant } | { kind: 'branch'; restaurant: Restaurant; branch: Branch } | null
  >(null);

  // Handlers for Branch
  const handleOpenEditBranch = (branch: Branch) => {
    setActiveMenuId(null);
    setEditingBranch(branch);
    setTargetRestaurantIdForNewBranch(branch.restaurantId);
    setIsBranchModalOpen(true);
  };

  const handleSaveBranch = async (data: CreateBranchInput, branchId?: string) => {
    if (branchId) {
      return updateBranch({ id: branchId, data });
    }
    return createBranch(data);
  };

  const handleConfirmDeleteBranch = async () => {
    if (!deletingBranch) return;
    try {
      await deleteBranch(deletingBranch.id);
      setDeletingBranch(null);
    } catch {
      // Error toast handled in hook
    }
  };

  const handleGoToMenuAndStock = (restaurantId: string, branchId: string) => {
    setActiveRestaurantId(restaurantId);
    setActiveBranchId(branchId);
    navigate(`${ROUTES.MENU}?restaurantId=${restaurantId}&branchId=${branchId}`);
  };

  const handleCopyUrl = (slug: string) => {
    const fullUrl = getBranchStorefrontHref(slug);
    navigator.clipboard.writeText(fullUrl);
    setCopiedSlug(slug);
    toast.success('Storefront link copied to clipboard!');
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  return (
    <DashboardLayout
      branchCount={totalBranches}
      restaurantCount={restaurants.length}
    >
      <div className="space-y-3 md:space-y-6">
        {/* Page Header */}
        <div className="flex flex-row items-center justify-between gap-3 md:gap-4">
          <div className="min-w-0">
            <h1 className="hidden md:block text-2xl sm:text-3xl font-bold text-text tracking-tight">
              Restaurants &amp; Branches
            </h1>
            <p className="text-xs sm:text-sm text-muted md:mt-1 font-medium">
              {restaurants.length} {restaurants.length === 1 ? 'concept' : 'concepts'} · {totalBranches} {totalBranches === 1 ? 'branch' : 'branches'} · {totalDishes} master {totalDishes === 1 ? 'dish' : 'dishes'}
            </p>
          </div>

          {canAddRestaurant && (
          <Button
            variant="primary"
            size="md"
            onClick={handleOpenCreateRestaurant}
            icon={<Plus size={16} />}
            className="hidden md:inline-flex shrink-0 whitespace-nowrap"
            aria-label="New restaurant"
          >
            <span className="md:hidden">New</span>
            <span className="hidden md:inline">New Restaurant</span>
          </Button>
          )}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="p-16 text-center text-muted flex flex-col items-center justify-center gap-3">
            <RefreshCw size={26} className="animate-spin text-primary" />
            <p className="text-xs font-medium">Loading restaurant concepts &amp; branches...</p>
          </div>
        )}

        {/* Error State */}
        {isError && (
          <div className="p-6 rounded-2xl bg-danger/10 border border-danger/25 text-danger flex items-center gap-3">
            <AlertCircle size={22} className="shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold">Failed to load restaurant concepts</p>
              <p className="text-xs opacity-80">
                {(error as any)?.message || 'An unexpected error occurred while fetching data.'}
              </p>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !isError && restaurants.length === 0 && (
          <div className="p-16 text-center rounded-2xl border border-dashed border-border bg-surface flex flex-col items-center justify-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary-soft-text flex items-center justify-center">
              <Utensils size={28} />
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="text-base font-bold text-text">No Restaurant Concepts Yet</h3>
              <p className="text-xs text-muted leading-relaxed">
                Start by creating your first restaurant concept (e.g. "Ananda Pure Veg"). You can then
                upload brand logos, organize categories, and launch physical QR storefront branches.
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              onClick={handleOpenCreateRestaurant}
              icon={<Plus size={15} />}
            >
              Add First Concept
            </Button>
          </div>
        )}

        {/* Restaurant Cards List */}
        {!isLoading && !isError && restaurants.length > 0 && (
          <div className="space-y-3 md:space-y-6 pb-20 md:pb-0">
            {restaurants.map((restaurant, rIdx) => {
              const branchCount =
                restaurant.branches?.length ?? restaurant._count?.branches ?? 0;
              const categoryCount = restaurant._count?.categories ?? 0;
              const dishCount = restaurant._count?.products ?? 0;
              const branches = restaurant.branches ?? [];
              const logoSrc = getMediaUrl(restaurant.logoUrl);
              const initialLetter = (restaurant.name || 'R').charAt(0).toUpperCase();

              return (
                <div
                  key={restaurant.id}
                  className="rounded-2xl border border-border bg-surface shadow-xs transition-all"
                >
                  {/* Top Row: Concept Details & Actions */}
                  <div className="p-3 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 md:gap-4 min-w-0">
                      {/* Avatar Letter Tile or Uploaded Brand Logo */}
                      {logoSrc ? (
                        <div className="w-12 h-12 md:w-14 md:h-14 rounded-2xl overflow-hidden border border-border bg-white dark:bg-zinc-800/90 shrink-0 flex items-center justify-center shadow-xs p-1">
                          <img
                            src={logoSrc}
                            alt={restaurant.name}
                            className="w-full h-full object-contain rounded-xl"
                          />
                        </div>
                      ) : (
                        <div
                          className={cn(
                            'w-12 h-12 md:w-14 md:h-14 rounded-2xl flex items-center justify-center font-bold text-2xl shrink-0 shadow-xs select-none',
                            getTileColor(restaurant.name, rIdx),
                          )}
                        >
                          {initialLetter}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <h2 className="text-base sm:text-lg font-bold text-text truncate">
                            {restaurant.name}
                          </h2>
                          <span className="hidden md:inline-block px-2.5 py-0.5 rounded-md bg-surface-2 text-muted text-xs font-mono border border-border/60">
                            /{restaurant.slug}
                          </span>
                        </div>
                        {restaurant.description && (
                          <p className="hidden md:block text-xs sm:text-sm text-muted mt-0.5 line-clamp-1">
                            {restaurant.description}
                          </p>
                        )}
                        <p className="text-xs text-muted/80 mt-1 font-medium">
                          {branchCount} {branchCount === 1 ? 'branch' : 'branches'} · {categoryCount} {categoryCount === 1 ? 'category' : 'categories'} · {dishCount} {dishCount === 1 ? 'dish' : 'dishes'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPhoneActions({ kind: 'restaurant', restaurant })}
                        aria-label={`More actions for ${restaurant.name}`}
                        className="md:hidden w-10 h-10 shrink-0 self-start -mr-1 rounded-[10px] text-muted hover:text-text hover:bg-surface-2 flex items-center justify-center cursor-pointer"
                      >
                        <MoreHorizontal size={18} />
                      </button>
                    </div>

                    {/* Concept Actions */}
                    <div className="hidden md:grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 self-start lg:self-center w-full lg:w-auto relative">
                      {rights(restaurant).theme && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenCustomizeTheme(restaurant)}
                        icon={<Palette size={14} />}
                        className="whitespace-nowrap w-full sm:w-auto justify-center"
                      >
                        Theme
                      </Button>
                      )}

                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        {rights(restaurant).edit && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEditRestaurant(restaurant)}
                          className="whitespace-nowrap flex-1 sm:flex-initial justify-center"
                        >
                          Edit
                        </Button>
                        )}

                        {/* Dropdown Menu for Restaurant */}
                        <div className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveMenuId(
                              activeMenuId === `restaurant-${restaurant.id}`
                                ? null
                                : `restaurant-${restaurant.id}`,
                            )
                          }
                          className="h-8 w-8 rounded-[8px] border border-border bg-transparent hover:bg-surface-2 text-muted hover:text-text flex items-center justify-center transition-colors cursor-pointer"
                          title="More options"
                        >
                          <MoreHorizontal size={15} />
                        </button>

                        {activeMenuId === `restaurant-${restaurant.id}` && (
                          <div
                            ref={menuRef}
                            className="absolute right-0 top-full mt-1.5 w-48 bg-surface rounded-xl border border-border shadow-xl py-1.5 z-30 animate-in fade-in zoom-in-95"
                          >
                            {rights(restaurant).menu && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                setActiveRestaurantId(restaurant.id);
                                navigate(`${ROUTES.MENU}?restaurantId=${restaurant.id}`);
                              }}
                              className="w-full text-left px-3.5 py-2 text-xs font-medium text-text hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                            >
                              <Layers size={14} className="text-muted" />
                              <span>View Master Menu</span>
                            </button>
                            )}
                            {rights(restaurant).theme && (
                            <button
                              type="button"
                              onClick={() => {
                                handleOpenCustomizeTheme(restaurant);
                              }}
                              className="w-full text-left px-3.5 py-2 text-xs font-medium text-text hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                            >
                              <Palette size={14} className="text-muted" />
                              <span>Customize Theme</span>
                            </button>
                            )}
                            {rights(restaurant).delete && (
                            <>
                            <div className="border-t border-border my-1" />
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                setDeletingRestaurant(restaurant);
                              }}
                              className="w-full text-left px-3.5 py-2 text-xs font-medium text-danger hover:bg-danger/10 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 size={14} />
                              <span>Delete Concept</span>
                            </button>
                            </>
                            )}
                          </div>
                        )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Nested Branches List */}
                  <div className="border-t border-border/70 bg-surface-2/30 dark:bg-zinc-950/40 rounded-b-2xl p-2 sm:p-5 space-y-2 md:space-y-3">
                    {branches.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted">
                        No branches configured for this concept yet. Add one from the{' '}
                        <button
                          type="button"
                          onClick={() => navigate(ROUTES.BRANCHES)}
                          className="font-semibold text-primary hover:underline cursor-pointer"
                        >
                          Branches page
                        </button>
                        .
                      </div>
                    ) : (
                      branches.map((branch) => {
                        const fullUrl = getBranchStorefrontHref(branch.slug);
                        const displayPath = getBranchDisplayPath(branch.slug);

                        return (
                          <div
                            key={branch.id}
                            className="pl-3 pr-1 py-1.5 md:p-3.5 sm:px-4 sm:py-3.5 rounded-xl border border-border bg-surface dark:bg-zinc-900/90 flex flex-row md:flex-col xl:flex-row items-center md:items-stretch xl:items-center justify-between gap-2 md:gap-3 shadow-2xs"
                          >
                            {/* Branch Name & Status */}
                            <div className="min-w-0 flex-1 md:flex-none xl:flex-1">
                              <div className="flex items-center gap-2">
                                {/* Phones: a green dot means the storefront is active */}
                                <span
                                  className="md:hidden w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                                  title="Active"
                                  aria-label="Active"
                                  role="img"
                                />
                                <span className="text-sm font-bold text-text line-clamp-2 md:line-clamp-none md:truncate">
                                  {branch.name}
                                </span>
                                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  Active
                                </span>
                              </div>
                              <p className="hidden md:block text-xs text-muted mt-1 truncate">
                                {[
                                  branch.address,
                                  branch.phone
                                    ? `${branch.countryCode ? `+${branch.countryCode} ` : ''}${branch.phone}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Storefront location'}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => setPhoneActions({ kind: 'branch', restaurant, branch })}
                              aria-label={`Actions for ${branch.name}`}
                              className="md:hidden w-10 h-10 shrink-0 rounded-[10px] text-muted hover:text-text hover:bg-surface-2 flex items-center justify-center cursor-pointer"
                            >
                              <MoreHorizontal size={18} />
                            </button>

                            {/* Branch Actions & URL Box */}
                            <div className="hidden md:flex items-center flex-wrap gap-2 sm:gap-2.5 w-full xl:w-auto xl:justify-end min-w-0">
                              {/* URL Pill with Copy, QR, External Link */}
                              <div className="flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border border-border bg-surface-2/60 dark:bg-zinc-800/80 dark:border-zinc-700/80 text-xs font-mono text-muted dark:text-zinc-300 w-full sm:w-auto max-w-full min-w-0">
                                <span className="truncate min-w-0 flex-1 sm:max-w-[220px]">
                                  {displayPath}
                                </span>
                                <div className="flex items-center gap-1 border-l border-border dark:border-zinc-700/80 pl-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyUrl(branch.slug)}
                                    title="Copy storefront link"
                                    className="p-0.5 text-muted hover:text-text dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                                  >
                                    {copiedSlug === branch.slug ? (
                                      <Check size={13} className="text-emerald-500" />
                                    ) : (
                                      <Copy size={13} />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQrModalBranch(branch)}
                                    title="Show QR Code"
                                    className="p-0.5 text-muted hover:text-text dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                                  >
                                    <QrCode size={13} />
                                  </button>
                                  <a
                                    href={fullUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="Open customer storefront"
                                    className="p-0.5 text-muted hover:text-text dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                                  >
                                    <ExternalLink size={13} />
                                  </a>
                                </div>
                              </div>

                              {/* Orders Count Badge & Primary Action */}
                              <div className="flex items-center justify-between sm:justify-start gap-2.5 w-full sm:w-auto">
                                {rights(restaurant).menu && (
                                <Button
                                  variant="primary-soft"
                                  size="sm"
                                  onClick={() => handleGoToMenuAndStock(restaurant.id, branch.id)}
                                  className="whitespace-nowrap font-semibold"
                                >
                                  Menu &amp; stock
                                </Button>
                                )}
                              </div>

                              {/* Edit Branch & More Menu */}
                              <div className="flex items-center gap-2 w-full sm:w-auto">
                                {rights(restaurant).editBranch && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenEditBranch(branch)}
                                  className="whitespace-nowrap flex-1 sm:flex-initial justify-center"
                                >
                                  Edit
                                </Button>
                                )}

                                {/* Branch More Menu */}
                                <div className="relative shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveMenuId(
                                      activeMenuId === `branch-${branch.id}`
                                        ? null
                                        : `branch-${branch.id}`,
                                    )
                                  }
                                  className="h-8 w-8 rounded-[8px] border border-border bg-transparent hover:bg-surface-2 text-muted hover:text-text flex items-center justify-center transition-colors cursor-pointer"
                                  title="Branch options"
                                >
                                  <MoreHorizontal size={14} />
                                </button>

                                {activeMenuId === `branch-${branch.id}` && (
                                  <div
                                    ref={menuRef}
                                    className="absolute right-0 top-full mt-1.5 w-44 bg-surface rounded-xl border border-border shadow-xl py-1.5 z-30 animate-in fade-in zoom-in-95"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        setQrModalBranch(branch);
                                      }}
                                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-text hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                                    >
                                      <QrCode size={13} className="text-muted" />
                                      <span>Show QR Code</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        handleCopyUrl(branch.slug);
                                      }}
                                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-text hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Copy size={13} className="text-muted" />
                                      <span>Copy Link</span>
                                    </button>
                                    {rights(restaurant).deleteBranch && (
                                    <>
                                    <div className="border-t border-border my-1" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null);
                                        setDeletingBranch(branch);
                                      }}
                                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-danger hover:bg-danger/10 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Trash2 size={13} />
                                      <span>Delete Branch</span>
                                    </button>
                                    </>
                                    )}
                                  </div>
                                )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Phones: add a restaurant with the round button at the bottom right */}
      {canAddRestaurant && (
      <button
        type="button"
        onClick={handleOpenCreateRestaurant}
        aria-label="New restaurant"
        className="md:hidden fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-full bg-primary text-white shadow-lg shadow-black/25 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
      >
        <Plus size={24} />
      </button>
      )}

      {/* Phones: actions for a restaurant or a branch */}
      <Sheet
        isOpen={Boolean(phoneActions)}
        onClose={() => setPhoneActions(null)}
        title={phoneActions?.kind === 'branch' ? phoneActions.branch.name : phoneActions?.restaurant.name || ''}
        size="sm"
      >
        {phoneActions && (
          <div className="space-y-1 -mx-1">
            {(phoneActions.kind === 'branch'
              ? (() => {
                  const { restaurant, branch } = phoneActions;
                  return [
                    ...(rights(restaurant).menu ? [{ key: 'menu', icon: <Layers size={17} />, label: 'Menu & stock', onClick: () => handleGoToMenuAndStock(restaurant.id, branch.id) }] : []),
                    { key: 'qr', icon: <QrCode size={17} />, label: 'Show QR code', onClick: () => setQrModalBranch(branch) },
                    { key: 'copy', icon: <Copy size={17} />, label: 'Copy storefront link', onClick: () => handleCopyUrl(branch.slug) },
                    { key: 'open', icon: <ExternalLink size={17} />, label: 'Open storefront menu', onClick: () => window.open(getBranchStorefrontHref(branch.slug), '_blank', 'noopener') },
                    ...(rights(restaurant).editBranch ? [{ key: 'edit', icon: <Pencil size={17} />, label: 'Edit branch', onClick: () => handleOpenEditBranch(branch) }] : []),
                    ...(rights(restaurant).deleteBranch ? [{ key: 'delete', icon: <Trash2 size={17} />, label: 'Delete branch', danger: true, onClick: () => setDeletingBranch(branch) }] : []),
                  ];
                })()
              : (() => {
                  const { restaurant } = phoneActions;
                  return [
                    ...(rights(restaurant).edit ? [{ key: 'edit', icon: <Pencil size={17} />, label: 'Edit restaurant', onClick: () => handleOpenEditRestaurant(restaurant) }] : []),
                    ...(rights(restaurant).theme ? [{ key: 'theme', icon: <Palette size={17} />, label: 'Customize theme', onClick: () => handleOpenCustomizeTheme(restaurant) }] : []),
                    ...(rights(restaurant).menu
                      ? [{
                          key: 'menu',
                          icon: <Layers size={17} />,
                          label: 'View master menu',
                          onClick: () => {
                            setActiveRestaurantId(restaurant.id);
                            navigate(`${ROUTES.MENU}?restaurantId=${restaurant.id}`);
                          },
                        }]
                      : []),
                    ...(rights(restaurant).delete ? [{ key: 'delete', icon: <Trash2 size={17} />, label: 'Delete restaurant', danger: true, onClick: () => setDeletingRestaurant(restaurant) }] : []),
                  ];
                })()
            ).map((item: { key: string; icon: React.ReactNode; label: string; danger?: boolean; onClick: () => void }) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setPhoneActions(null);
                  item.onClick();
                }}
                className={cn(
                  'w-full min-h-12 px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-left cursor-pointer',
                  item.danger ? 'text-danger hover:bg-danger/10' : 'text-text hover:bg-surface-2',
                )}
              >
                <span className="shrink-0">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        )}
      </Sheet>

      {/* Instagram-Style Branded Stand QR Modal */}
      <InstagramQRModal
        branch={qrModalBranch}
        restaurant={
          qrModalBranch
            ? restaurants.find((r) => r.id === qrModalBranch.restaurantId) || null
            : null
        }
        isOpen={Boolean(qrModalBranch)}
        onClose={() => setQrModalBranch(null)}
      />

      {/* Restaurant Create / Edit Modal (with Logo Upload) */}
      <RestaurantModal
        isOpen={isRestaurantModalOpen}
        onClose={() => setIsRestaurantModalOpen(false)}
        restaurant={editingRestaurant}
        onSubmit={handleSaveRestaurant}
      />

      {/* Branch Create / Edit Modal */}
      <BranchModal
        isOpen={isBranchModalOpen}
        onClose={() => {
          setIsBranchModalOpen(false);
          setEditingBranch(null);
          setTargetRestaurantIdForNewBranch(null);
        }}
        initialData={editingBranch}
        defaultRestaurantId={targetRestaurantIdForNewBranch}
        onSubmitBranch={handleSaveBranch}
      />

      {/* Delete Restaurant Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingRestaurant)}
        onClose={() => setDeletingRestaurant(null)}
        onConfirm={handleConfirmDeleteRestaurant}
        title={`Delete "${deletingRestaurant?.name}"?`}
        message={`Are you sure you want to delete this restaurant concept? All associated branches, menu categories, and product items will be permanently removed. This action cannot be undone.`}
        confirmText="Delete Concept"
        variant="danger"
        isLoading={isDeletingRestaurant}
      />

      {/* Delete Branch Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingBranch)}
        onClose={() => setDeletingBranch(null)}
        onConfirm={handleConfirmDeleteBranch}
        title={`Delete "${deletingBranch?.name}"?`}
        message={`Are you sure you want to delete this branch? All QR links and storefront configurations for this location will be deactivated.`}
        confirmText="Delete Branch"
        variant="danger"
        isLoading={isDeletingBranch}
      />
    </DashboardLayout>
  );
};
