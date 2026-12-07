import React, { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  UtensilsCrossed,
  Plus,
  Search,
  Pencil,
  Trash2,
  MoreHorizontal,
  Globe,
  Loader2,
  FileUp,
  ImagePlus,
  FolderPlus,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button, ConfirmModal, Sheet, toast } from '../../components/ui';
import { useBranches } from '../branches/hooks/useBranches';
import { useScope } from '../../hooks/useScope';
import { useCurrencyStore } from '../../store/useCurrencyStore';
import { SUPPORTED_CURRENCIES } from '../../config/currencies.config';
import { useMenu } from './hooks/useMenu';
import { useInstantStock } from './hooks/useInstantStock';
import { StockControl } from './components/StockControl';
import { CategoryModal } from './components/CategoryModal';
import { DishModal } from './components/DishModal';
import { BranchMatrixTable } from './components/BranchMatrixTable';
import { AiMenuImportModal } from './components/AiMenuImportModal';
import { AiPhotoToolbar } from '../ai-images/AiPhotoToolbar';
import { useAiImageJobs, useAiImageOptions } from '../ai-images/hooks';
import { PhotoViewer } from '../ai-images/DishThumb';
import { TranslateMenuModal } from './components/TranslateMenuModal';
import { getMediaUrl, cn } from '../../lib/utils';
import { ROUTES } from '../../constants/routes';
import { usePermissions } from '../../hooks/usePermissions';
import type { Category, Product } from './api/menu-api';
import { useUrlTab } from '../../hooks/useUrlTab';
import { useIsMobile } from '../../hooks/useIsMobile';

export const MenuPage: React.FC = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { branches } = useBranches();
  const { currentCurrency, formatPrice } = useCurrencyStore();
  const { can, isOwner, isBranchAllowed, canEditCatalog } = usePermissions();
  // Shared dishes and categories change every outlet: only for owners and staff with all outlets.
  // Staff limited to some outlets keep stock, outlet price and show/hide for their own outlets.
  const canManageCatalog = can('menu', 'edit') && canEditCatalog;

  // Mode View: 'catalog' (Master Brand Catalog) OR 'branch' (Branch Availability Matrix)
  // Dishes or By branch, kept in the address (?tab=branch) so a reload stays there
  const [viewMode, setViewMode] = useUrlTab('tab', ['catalog', 'branch'] as const, 'catalog');

  // Other pages link here with ?restaurantId= (and sometimes &branchId=):
  // apply them once to the shared top-bar choice, then drop them from the URL
  const {
    restaurants,
    restaurant: activeRestaurant,
    restaurantId: effectiveRestaurantId,
    isLoading: isScopeLoading,
    branchId: scopeBranchId,
    setRestaurantId,
    setBranchId,
  } = useScope();
  const isMobile = useIsMobile();
  useEffect(() => {
    const rId = searchParams.get('restaurantId');
    const bId = searchParams.get('branchId');
    if (!rId && !bId) return;
    if (isScopeLoading) return;
    const linkedBranch = bId && bId !== 'ALL' ? branches.find((b) => b.id === bId) : undefined;
    const targetRestaurantId = rId || linkedBranch?.restaurantId;
    if (targetRestaurantId && restaurants.some((r) => r.id === targetRestaurantId)) {
      setRestaurantId(targetRestaurantId);
    }
    if (bId) setBranchId(bId);
    const next = new URLSearchParams(searchParams);
    next.delete('restaurantId');
    next.delete('branchId');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isScopeLoading]);

  // Dishes whose AI photo is still being made show a spinner on their picture
  const aiJobs = useAiImageJobs(effectiveRestaurantId, Boolean(effectiveRestaurantId));
  const aiPending = new Set(aiJobs?.pendingProductIds || []);
  const aiOptions = useAiImageOptions(effectiveRestaurantId, Boolean(effectiveRestaurantId));
  // Phones: AI tools, import and translate sit behind one "More" button
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [aiPickerSignal, setAiPickerSignal] = useState(0);
  const [viewingPhoto, setViewingPhoto] = useState<{ name: string; src: string; dish: Product } | null>(null);

  // Local State
  const [searchQuery, setSearchQuery] = useState('');
  const [defaultAddCategoryId, setDefaultAddCategoryId] = useState<string | undefined>(undefined);
  const [openActionDishId, setOpenActionDishId] = useState<string | null>(null);

  // Modals State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  const [isDishModalOpen, setIsDishModalOpen] = useState(false);
  const [isAiImportModalOpen, setIsAiImportModalOpen] = useState(false);
  const [isTranslateModalOpen, setIsTranslateModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<Product | null>(null);
  const [deletingDish, setDeletingDish] = useState<Product | null>(null);

  // Fetch Categories & Dishes for active restaurant
  const {
    categories,
    products: serverProducts,
    isProductsLoading,
    createCategory,
    updateCategory,
    deleteCategory,
    createProduct,
    updateProduct,
    deleteProduct,
    refetchProducts,
  } = useMenu(effectiveRestaurantId, {
    search: searchQuery || undefined,
  });

  // Filter and stably sort branches belonging to this active restaurant (oldest first, matching matrix columns)
  const restaurantBranches = branches
    .filter((b) => b.restaurantId === effectiveRestaurantId && isBranchAllowed(b.id))
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());

  // Master product toggle across branches
  const { setStock, applyTaps } = useInstantStock(effectiveRestaurantId);
  // A tap on a dish row uses that row's switch (so both move at once)
  const rowToggles = React.useRef<Record<string, () => void>>({});
  // The dishes as the owner last set them (taps show at once, before the server answers)
  const products = applyTaps(serverProducts);

  // One outlet picked in the top bar (restaurants with several outlets): the list shows and changes
  // that outlet's price and stock. Otherwise a change applies to every outlet.
  const hasSeveralOutlets = restaurantBranches.length > 1;
  const focusBranch =
    hasSeveralOutlets && scopeBranchId !== 'ALL' ? restaurantBranches.find((b) => b.id === scopeBranchId) || null : null;
  // The side-by-side outlet table is for larger screens and only when there is more than one outlet
  // (Outlet-limited staff also get it with one outlet: it is where they set their outlet's prices)
  const showTabs = !isMobile && (hasSeveralOutlets || (!canManageCatalog && can('menu', 'edit') && restaurantBranches.length > 0));
  const activeView = showTabs ? viewMode : 'catalog';

  /** In stock where it matters: at the chosen outlet, or at every outlet */
  const isDishAvailable = (dish: Product) => {
    const map = new Map((dish.branchProducts || []).map((bp) => [bp.branchId, bp]));
    const at = (id: string) => map.get(id)?.isAvailable ?? true;
    if (focusBranch) return at(focusBranch.id);
    return restaurantBranches.every((b) => at(b.id));
  };

  const handleSwitchMode = (mode: 'catalog' | 'branch') => {
    setViewMode(mode);
    if (mode === 'catalog') {
      refetchProducts();
    }
  };

  // Category handlers
  const handleOpenNewCategory = () => {
    setEditingCategory(null);
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (data: { restaurantId: string; name: string; description?: string }) => {
    if (editingCategory) {
      await updateCategory({
        id: editingCategory.id,
        data: { name: data.name, description: data.description },
      });
      toast.success(`Category "${data.name}" updated!`, 'Saved');
    } else {
      await createCategory({
        restaurantId: data.restaurantId,
        name: data.name,
        description: data.description,
      });
      toast.success(`Category "${data.name}" created!`, 'Created');
    }
    setIsCategoryModalOpen(false);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) return;
    await deleteCategory(deletingCategory.id);
    toast.success(`Category "${deletingCategory.name}" deleted.`, 'Deleted');
    setDeletingCategory(null);
  };

  // Dish handlers
  const handleOpenNewDish = (catId?: string) => {
    setEditingDish(null);
    setDefaultAddCategoryId(catId);
    setIsDishModalOpen(true);
  };

  const handleOpenEditDish = (dish: Product) => {
    setEditingDish(dish);
    setDefaultAddCategoryId(undefined);
    setIsDishModalOpen(true);
  };

  const reportAiImage = (result?: { queued: number; message: string }) => {
    if (!result) return;
    (result.queued ? toast.success : toast.error)(result.message);
    void queryClient.invalidateQueries({ queryKey: ['ai-image-jobs'] });
  };

  const handleSaveDish = async (formData: FormData) => {
    if (editingDish) {
      const saved: any = await updateProduct({ id: editingDish.id, data: formData });
      await refetchProducts();
      toast.success(`Dish "${editingDish.name}" updated!`, 'Saved');
      reportAiImage(saved?.aiImage);
    } else {
      const saved: any = await createProduct(formData);
      await refetchProducts();
      toast.success('New dish added to catalog!', 'Created');
      reportAiImage(saved?.aiImage);
    }
    setIsDishModalOpen(false);
  };

  const handleConfirmDeleteDish = async () => {
    if (!deletingDish) return;
    await deleteProduct(deletingDish.id);
    toast.success(`Dish "${deletingDish.name}" deleted.`, 'Deleted');
    setDeletingDish(null);
  };

  // Stock filter in Master Catalog: 'all' | 'available' | 'sold_out'
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'sold_out'>('all');

  // Summary counts per dish across branches
  const totalDishes = products.length;
  let availableDishesCount = 0;
  let soldOutDishesCount = 0;

  products.forEach((dish) => {
    if (isDishAvailable(dish)) availableDishesCount++;
    else soldOutDishesCount++;
  });

  // Currency resolution
  const brandCurrencyCode = activeRestaurant?.defaultCurrency || currentCurrency.code;
  const brandCurrencyObj =
    SUPPORTED_CURRENCIES.find((c) => c.code === brandCurrencyCode) || currentCurrency;

  return (
    <DashboardLayout
      branchCount={branches.length}
      restaurantCount={restaurants.length}
    >
      <div className="space-y-3 md:space-y-4">
        {/* Title: larger screens only, phones show it in the top bar */}
        <div className="hidden md:block">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text">Digital Menu</h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Manage dishes and what each branch sells.
          </p>
        </div>

        {can('menu', 'view') && !canManageCatalog && (
          <div className="p-3 rounded-[10px] bg-primary/5 border border-primary/20 text-xs text-muted leading-relaxed">
            <span className="font-semibold text-text">You can change stock{showTabs ? ', outlet prices' : ''} for your outlets.</span>{' '}
            Adding, editing or deleting dishes and categories (and AI import or translation) changes the menu of every
            outlet, so it needs access to all outlets. Ask the owner if you need it.
          </div>
        )}

        {/* Tabs: larger screens with more than one outlet. Phones use the outlet picker in the top bar. */}
        {showTabs && (
        <div className="flex items-center gap-6 border-b border-border text-sm font-semibold md:pt-1 overflow-x-auto scrollbar-none whitespace-nowrap">
          <button
            type="button"
            onClick={() => handleSwitchMode('catalog')}
            className={cn(
              'pb-2.5 flex items-center gap-2 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap',
              viewMode === 'catalog'
                ? 'text-primary font-bold border-b-2 border-primary'
                : 'text-muted hover:text-text',
            )}
          >
            <span className="md:hidden">Dishes</span>
            <span className="hidden md:inline">Master Catalog</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('branch')}
            className={cn(
              'pb-2.5 flex items-center gap-2 cursor-pointer transition-colors relative shrink-0 whitespace-nowrap',
              viewMode === 'branch'
                ? 'text-primary font-bold border-b-2 border-primary'
                : 'text-muted hover:text-text',
            )}
          >
            <span className="md:hidden">By branch</span>
            <span className="hidden md:inline">Branch Availability</span>
            {restaurantBranches.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary/15 text-primary font-bold">
                {restaurantBranches.length}
              </span>
            )}
          </button>
        </div>
        )}

        {/* TAB 1: MASTER CATALOG VIEW */}
        {activeView === 'catalog' && (
          <div className="space-y-4 pb-20 md:pb-0">
            {/* Filter & Actions Bar */}
            <div className="flex flex-col gap-2 md:gap-3 p-2.5 md:p-3.5 rounded-[12px] bg-surface border border-border">
              {/* Row 1: Search & Primary Actions */}
              <div className="flex items-center justify-between gap-2 md:gap-2.5">
                {/* Search */}
                <div className="relative flex-1 min-w-0 md:max-w-[260px] lg:max-w-[300px] h-10 md:h-9">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                  />
                  <input
                    type="search"
                    aria-label="Search dishes"
                    placeholder="Search dishes..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-full pl-9 pr-3 text-xs bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-muted focus:outline-none focus:border-primary"
                  />
                </div>

                {canManageCatalog && (
                  <button
                    type="button"
                    onClick={() => setIsMoreOpen(true)}
                    aria-label="More menu tools"
                    className="md:hidden w-10 h-10 shrink-0 rounded-[8px] border border-border bg-surface-2 text-text flex items-center justify-center cursor-pointer"
                  >
                    <MoreHorizontal size={18} />
                  </button>
                )}

                {canManageCatalog && (
                  <div className="hidden md:flex flex-wrap items-center gap-2 md:w-auto md:justify-end shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsAiImportModalOpen(true)}
                      className="flex-1 sm:flex-initial justify-center h-9 px-3 rounded-[8px] bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
                    >
                      AI Menu Import
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsTranslateModalOpen(true)}
                      className="flex-1 sm:flex-initial justify-center h-9 px-3 rounded-[8px] bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
                      title="Translate Menu into Regional Languages"
                    >
                      <Globe size={13} className="shrink-0" /> Translate Menu
                    </button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenNewDish()}
                      icon={<Plus size={14} />}
                      className="w-full sm:w-auto justify-center h-9 whitespace-nowrap shrink-0"
                    >
                      Add Dish
                    </Button>
                  </div>
                )}
              </div>

              {canManageCatalog && (
                <AiPhotoToolbar
                  restaurantId={effectiveRestaurantId}
                  products={products}
                  openSignal={aiPickerSignal}
                  hideGenerateOnPhone
                />
              )}

              {/* Row 2: Stock Counter Pills */}
              <div
                aria-label="Filter by stock"
                className="flex items-center gap-1.5 pt-2 md:pt-2.5 border-t border-border/60 overflow-x-auto scrollbar-none"
              >
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={cn(
                    'px-2.5 py-1 min-h-8 md:min-h-0 rounded-[6px] text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0',
                    stockFilter === 'all'
                      ? 'bg-surface-2 border border-border text-text font-bold shadow-2xs'
                      : 'text-muted hover:text-text border border-transparent',
                  )}
                >
                  {totalDishes} dishes
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('available')}
                  className={cn(
                    'px-2.5 py-1 min-h-8 md:min-h-0 rounded-[6px] text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0',
                    stockFilter === 'available'
                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                      : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15',
                  )}
                >
                  {availableDishesCount} available
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('sold_out')}
                  className={cn(
                    'px-2.5 py-1 min-h-8 md:min-h-0 rounded-[6px] text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0',
                    stockFilter === 'sold_out'
                      ? 'bg-red-500/20 border border-red-500/40 text-red-600 dark:text-red-400 shadow-2xs'
                      : 'bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/15',
                  )}
                >
                  {soldOutDishesCount} sold out
                </button>
              </div>
            </div>

            {/* Categorized Dish Sections */}
            {isProductsLoading ? (
              <div className="p-12 text-center text-muted bg-surface rounded-[12px] border border-border">
                <p className="text-xs">Loading master dishes...</p>
              </div>
            ) : categories.length === 0 ? (
              <div className="p-12 text-center bg-surface border border-dashed border-border rounded-[12px] space-y-3">
                <UtensilsCrossed size={24} className="mx-auto text-muted/60" />
                <div>
                  <h3 className="text-sm font-semibold text-text">No Categories Created</h3>
                  <p className="text-xs text-muted max-w-sm mx-auto mt-1">
                    Create food categories (e.g. Starters, Main Dish) to organize your dishes.
                  </p>
                </div>
                {canManageCatalog && (
                  <Button variant="primary" size="sm" onClick={handleOpenNewCategory}>
                    + Create First Category
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {categories.map((cat) => {
                  const catProducts = products
                    .filter((p) => p.categoryId === cat.id)
                    .filter((dish) => {
                      if (stockFilter === 'all') return true;
                      const available = isDishAvailable(dish);
                      return stockFilter === 'available' ? available : !available;
                    });

                  return (
                    <div key={cat.id} className="space-y-2">
                      {/* Category Section Header */}
                      <div className="flex items-center justify-between gap-2 px-1 group/cathead">
                        <div className="flex items-center gap-1 md:gap-2 min-w-0">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-muted truncate">
                            {cat.name} · {catProducts.length}
                          </h3>
                          {/* Hover Edit & Delete Category */}
                          <div className="flex md:hidden md:group-hover/cathead:flex md:group-focus-within/cathead:flex items-center gap-0.5 md:gap-1 shrink-0">
                            {canManageCatalog && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditCategory(cat)}
                                className="w-8 h-8 md:w-auto md:h-auto md:p-1 flex items-center justify-center rounded text-muted hover:text-primary transition-colors cursor-pointer"
                                title="Edit Category"
                                aria-label={`Edit category ${cat.name}`}
                              >
                                <Pencil size={11} />
                              </button>
                            )}
                            {canManageCatalog && (
                              <button
                                type="button"
                                onClick={() => setDeletingCategory(cat)}
                                className="w-8 h-8 md:w-auto md:h-auto md:p-1 flex items-center justify-center rounded text-muted hover:text-danger transition-colors cursor-pointer"
                                title="Delete Category"
                                aria-label={`Delete category ${cat.name}`}
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </div>

                        {canManageCatalog && (
                          <button
                            type="button"
                            onClick={() => handleOpenNewDish(cat.id)}
                            className="shrink-0 min-h-8 text-xs font-semibold text-[#c2410c] dark:text-orange-400 hover:underline cursor-pointer"
                            aria-label={`Add dish to ${cat.name}`}
                          >
                            <span className="md:hidden">+ Add</span>
                            <span className="hidden md:inline">+ Add to {cat.name}</span>
                          </button>
                        )}
                      </div>

                      {/* Category Dishes List */}
                      {catProducts.length === 0 ? (
                        <div className="p-4 rounded-[10px] bg-surface-2/40 border border-dashed border-border text-center text-xs text-muted">
                          No dishes in {cat.name} yet.{' '}
                          {canManageCatalog && (
                            <button
                              type="button"
                              onClick={() => handleOpenNewDish(cat.id)}
                              className="text-[#c2410c] dark:text-orange-400 hover:underline font-semibold cursor-pointer"
                            >
                              Add one now
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {catProducts.map((dish) => {
                            const imageSrc = getMediaUrl(dish.imageUrl);

                            // Compute branch stock dots
                            const branchProductsMap = new Map(
                              (dish.branchProducts || []).map((bp) => [bp.branchId, bp]),
                            );

                            let inStockCount = 0;
                            const branchStatuses = restaurantBranches.map((b) => {
                              const bp = branchProductsMap.get(b.id);
                              const isAvailable = bp ? bp.isAvailable : true;
                              if (isAvailable) inStockCount++;
                              return { branch: b, isAvailable };
                            });

                            const focusRow = focusBranch ? branchProductsMap.get(focusBranch.id) : undefined;
                            const isAvailableMaster = focusBranch
                              ? (focusRow?.isAvailable ?? true)
                              : inStockCount > 0 || restaurantBranches.length === 0;
                            const shownPrice =
                              focusRow?.priceOverride != null
                                ? Number(focusRow.priceOverride)
                                : Number(dish.basePrice ?? dish.price ?? 0);
                            const priceText = `${brandCurrencyObj.symbol}${shownPrice.toFixed(0)}`;

                            // Called by the switch after it has already moved on screen
                            const saveStock = (next: boolean, current: boolean) => {
                              const branchIds = (focusBranch ? [focusBranch] : restaurantBranches).map((b) => b.id);
                              setStock(
                                { id: dish.id, name: dish.name, where: focusBranch ? ` at ${focusBranch.name}` : '' },
                                branchIds,
                                next,
                                current,
                              );
                            };
                            const toggleAvailability = () => rowToggles.current[dish.id]?.();

                            return (
                              <div
                                key={dish.id}
                                onClick={() => {
                                  // Clicking the row switches the dish between available and sold out.
                                  // The photo, the switch and the menu button stop the click themselves.
                                  toggleAvailability();
                                }}
                                title={
                                  can('menu', 'toggleStock')
                                    ? isAvailableMaster
                                      ? 'Click to mark sold out'
                                      : 'Click to mark available'
                                    : undefined
                                }
                                className={cn(
                                  'p-3 rounded-[12px] bg-surface border border-border hover:border-border/80 hover:bg-surface-2/40 transition-all cursor-pointer flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 shadow-2xs group',
                                  !isAvailableMaster && 'opacity-70',
                                )}
                              >
                                {/* Left: photo, full name, description (phones: price on the right) */}
                                <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    title={
                                      aiPending.has(dish.id)
                                        ? 'AI photo is being made'
                                        : imageSrc
                                          ? 'View photo'
                                          : 'Add a photo'
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (imageSrc) setViewingPhoto({ name: dish.name, src: imageSrc, dish });
                                      else if (canManageCatalog) handleOpenEditDish(dish);
                                    }}
                                    className="relative w-12 h-12 rounded-[10px] bg-amber-600 overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-sm shadow-2xs cursor-pointer"
                                  >
                                    {imageSrc ? (
                                      <img
                                        src={imageSrc}
                                        alt={dish.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span>{dish.name.slice(0, 1)}</span>
                                    )}
                                    {aiPending.has(dish.id) && (
                                      <span
                                        role="status"
                                        aria-label="AI photo is being made"
                                        className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-0.5"
                                      >
                                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                                        <span className="text-[8px] font-bold text-white leading-none">AI</span>
                                      </span>
                                    )}
                                  </button>

                                  <div className="min-w-0 flex-1">
                                    <h4 className="text-sm md:text-xs font-bold text-text leading-snug break-words md:truncate">
                                      {dish.name}
                                    </h4>
                                    {dish.description && (
                                      <p className="text-xs md:text-[11px] text-muted leading-snug line-clamp-2 md:line-clamp-none md:truncate max-w-md mt-0.5">
                                        {dish.description}
                                      </p>
                                    )}
                                  </div>
                                  <span className="md:hidden shrink-0 text-sm font-bold text-text font-mono pt-0.5">{priceText}</span>
                                </div>

                                {/* Right: Branch Dots + Price + Switch + Menu */}
                                <div
                                  className="flex items-center gap-2 md:gap-4 md:shrink-0 pt-2 md:pt-0 border-t border-border/60 md:border-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* Phones: Available / Sold out, then the switch and the menu */}
                                  <StockControl
                                    dishName={dish.name}
                                    available={isAvailableMaster}
                                    canToggle={can('menu', 'toggleStock') && restaurantBranches.length > 0}
                                    note={
                                      focusBranch
                                        ? ` · ${focusBranch.name}`
                                        : hasSeveralOutlets && inStockCount > 0 && inStockCount < restaurantBranches.length
                                          ? ` · ${inStockCount} of ${restaurantBranches.length} outlets`
                                          : undefined
                                    }
                                    title={
                                      !can('menu', 'toggleStock')
                                        ? 'You do not have permission to change dish availability'
                                        : `Mark ${isAvailableMaster ? 'sold out' : 'in stock'} ${focusBranch ? `at ${focusBranch.name}` : 'at all outlets'}`
                                    }
                                    onChange={saveStock}
                                    registerToggle={(t) => {
                                      rowToggles.current[dish.id] = t;
                                    }}
                                  >
                                    {/* Branch Dots Indicator matching Sample Image 1 */}
                                    {restaurantBranches.length > 0 && !focusBranch && (
                                      <div
                                        className="hidden md:flex items-center gap-1.5"
                                        title={`${inStockCount} of ${restaurantBranches.length} branches in stock`}
                                      >
                                        <div className="flex items-center gap-1">
                                          {branchStatuses.map((st, i) => (
                                            <span
                                              key={st.branch.id || i}
                                              className={cn(
                                                'w-2 h-2 rounded-full',
                                                st.isAvailable
                                                  ? 'bg-emerald-600'
                                                  : 'bg-neutral-300 dark:bg-neutral-700',
                                              )}
                                              title={`${st.branch.name}: ${st.isAvailable ? 'In Stock' : 'Out of Stock'}`}
                                            />
                                          ))}
                                        </div>
                                        <span className="text-[11px] text-muted font-mono font-bold">
                                          {inStockCount}/{restaurantBranches.length}
                                        </span>
                                      </div>
                                    )}

                                    {/* Price (the chosen outlet's own price when it has one) */}
                                    <span className="hidden md:inline text-xs font-bold text-text font-mono">{priceText}</span>
                                  </StockControl>

                                  {/* 3-dots Menu Button */}
                                  {canManageCatalog && (
                                    <div className="relative">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenActionDishId(
                                            openActionDishId === dish.id ? null : dish.id,
                                          )
                                        }
                                        className="w-9 h-9 md:w-auto md:h-auto md:p-1 flex items-center justify-center rounded-[6px] text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
                                        title="Dish Actions"
                                        aria-label={`Actions for ${dish.name}`}
                                      >
                                        <MoreHorizontal size={15} />
                                      </button>

                                      {/* Popover Action Menu */}
                                      {openActionDishId === dish.id && (
                                        <div className="absolute right-0 top-full mt-1 w-32 rounded-[8px] bg-surface border border-border shadow-lg py-1 z-30 text-xs">
                                          {canManageCatalog && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenActionDishId(null);
                                                handleOpenEditDish(dish);
                                              }}
                                              className="w-full text-left px-3 py-2.5 md:py-1.5 hover:bg-surface-2 flex items-center gap-2 text-text cursor-pointer"
                                            >
                                              <Pencil size={12} />
                                              <span>Edit Dish</span>
                                            </button>
                                          )}
                                          {canManageCatalog && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenActionDishId(null);
                                                setDeletingDish(dish);
                                              }}
                                              className="w-full text-left px-3 py-2.5 md:py-1.5 hover:bg-danger/10 text-danger flex items-center gap-2 cursor-pointer"
                                            >
                                              <Trash2 size={12} />
                                              <span>Delete Dish</span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom explanatory note matching Sample Image 1 */}
            {restaurantBranches.length > 0 && (
              <p className="hidden sm:block text-[11px] text-muted pt-2">
                The dots on each row show{' '}
                <span className="font-semibold text-text">
                  {restaurantBranches.map((b) => b.name).join(', ')}
                </span>{' '}
                in order (green = in stock).
              </p>
            )}
          </div>
        )}

        {/* TAB 2: BRANCH AVAILABILITY MATRIX VIEW */}
        {activeView === 'branch' && (
          <div className="space-y-4">
            <BranchMatrixTable
              restaurantId={effectiveRestaurantId}
              onAddBranchClick={() => navigate(ROUTES.BRANCHES)}
            />
          </div>
        )}
      </div>

      {/* Phones: Add Dish as a round button at the bottom right */}
      {activeView === 'catalog' && canManageCatalog && (
        <button
          type="button"
          onClick={() => handleOpenNewDish()}
          aria-label="Add dish"
          className="md:hidden fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-full bg-primary text-white shadow-lg shadow-black/25 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <Plus size={24} />
        </button>
      )}

      <Sheet isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} title="Menu tools" size="sm">
        <div className="space-y-1 -mx-1">
          {[
            canManageCatalog && {
              key: 'category',
              icon: <FolderPlus size={18} />,
              label: 'Add category',
              hint: 'Group dishes, for example Starters',
              onClick: handleOpenNewCategory,
            },
            canManageCatalog && {
              key: 'import',
              icon: <FileUp size={18} />,
              label: 'AI Menu Import',
              hint: 'Add dishes from a photo or PDF of your menu',
              onClick: () => setIsAiImportModalOpen(true),
            },
            canManageCatalog && {
              key: 'translate',
              icon: <Globe size={18} />,
              label: 'Translate Menu',
              hint: 'Show your menu in other languages',
              onClick: () => setIsTranslateModalOpen(true),
            },
            canManageCatalog && aiOptions?.enabled && {
              key: 'photos',
              icon: <ImagePlus size={18} />,
              label: 'Generate AI photos',
              hint: 'Make photos for dishes without one',
              onClick: () => setAiPickerSignal((n) => n + 1),
            },
          ]
            .filter((item): item is Exclude<typeof item, false | undefined | null> => Boolean(item))
            .map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  item.onClick();
                }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left hover:bg-surface-2 cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-text">{item.label}</span>
                  <span className="block text-xs text-muted">{item.hint}</span>
                </span>
              </button>
            ))}
        </div>
      </Sheet>

      {/* Category Modal */}
      <CategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        restaurants={restaurants}
        defaultRestaurantId={effectiveRestaurantId}
        restaurantId={effectiveRestaurantId}
        initialData={editingCategory}
        onSubmit={handleSaveCategory}
      />

      {/* Dish Modal */}
      <DishModal
        isOpen={isDishModalOpen}
        onClose={() => setIsDishModalOpen(false)}
        restaurants={restaurants}
        defaultRestaurantId={effectiveRestaurantId}
        defaultCategoryId={defaultAddCategoryId}
        categories={categories}
        branches={branches}
        initialData={editingDish}
        onSubmit={handleSaveDish}
        onBranchUpdated={refetchProducts}
      />

      {/* Confirm Delete Dish Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingDish)}
        onClose={() => setDeletingDish(null)}
        onConfirm={handleConfirmDeleteDish}
        title={`Delete "${deletingDish?.name}"?`}
        message="This will remove this dish from the master catalog and from all physical branches."
        confirmText="Delete Dish"
        variant="danger"
      />

      {/* Confirm Delete Category Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingCategory)}
        onClose={() => setDeletingCategory(null)}
        onConfirm={handleConfirmDeleteCategory}
        title={`Delete Category "${deletingCategory?.name}"?`}
        message="Are you sure you want to delete this category? Associated dishes will become uncategorized."
        confirmText="Delete Category"
        variant="danger"
      />
      {viewingPhoto && (
        <PhotoViewer
          item={{ name: viewingPhoto.name }}
          src={viewingPhoto.src}
          onClose={() => setViewingPhoto(null)}
          onChange={canManageCatalog ? () => handleOpenEditDish(viewingPhoto.dish) : undefined}
        />
      )}

      {/* AI Menu Import Modal */}
      <AiMenuImportModal
        isOpen={isAiImportModalOpen}
        onClose={() => setIsAiImportModalOpen(false)}
        onSuccess={() => refetchProducts()}
        restaurants={restaurants}
        defaultRestaurantId={effectiveRestaurantId}
      />

      {/* Multilingual Menu Translation Modal */}
      <TranslateMenuModal
        isOpen={isTranslateModalOpen}
        onClose={() => setIsTranslateModalOpen(false)}
        restaurantId={effectiveRestaurantId}
        categories={categories}
        products={products}
        onTranslationComplete={() => refetchProducts()}
      />
    </DashboardLayout>
  );
};
