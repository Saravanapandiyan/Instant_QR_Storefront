import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  Store,
  Search,
  RefreshCw,
  UtensilsCrossed,
  Check,
  X,
  Edit2,
} from 'lucide-react';
import { useRestaurantMatrix } from '../../branches/hooks/useRestaurantMatrix';
import { useCurrencyStore } from '../../../store/useCurrencyStore';
import { usePermissions } from '../../../hooks/usePermissions';
import { useScope } from '../../../hooks/useScope';
import { getMediaUrl, cn } from '../../../lib/utils';
import { Button, Sheet } from '../../../components/ui';

interface BranchMatrixTableProps {
  restaurantId: string;
  onAddBranchClick: () => void;
}

export const BranchMatrixTable: React.FC<BranchMatrixTableProps> = ({
  restaurantId,
  onAddBranchClick,
}) => {
  const { matrix, isLoading, isError, error, refetch, updateOverride } =
    useRestaurantMatrix(restaurantId);
  const { formatPrice } = useCurrencyStore();
  const { can, isBranchAllowed } = usePermissions();
  // The outlet chosen in the top bar: 'ALL' or one outlet
  const { branchId: scopeBranchId } = useScope();

  const canToggleStock = can('menu', 'toggleStock');
  // Outlet price: an outlet-level change, allowed at the outlets this person may use
  const canEditPrice = can('menu', 'edit');
  const canCreateBranch = can('branches', 'create');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'out_of_stock' | 'price_overrides'>('all');
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  // Checkbox multi-select state
  const [selectedDishIds, setSelectedDishIds] = useState<string[]>([]);
  const [isBulkActing, setIsBulkActing] = useState(false);
  const [bulkPriceModalOpen, setBulkPriceModalOpen] = useState(false);
  const [bulkPriceValue, setBulkPriceValue] = useState('');

  // Inline price editing
  const [editingCell, setEditingCell] = useState<{ branchId: string; productId: string } | null>(
    null,
  );
  const [tempPrice, setTempPrice] = useState('');
  // Switches being saved: they show the new state at once and ignore further taps until saved.
  // (Declared before the early returns below: hooks must run in the same order on every render.)
  const [savingCells, setSavingCells] = useState<Record<string, boolean>>({});

  if (isLoading) {
    return (
      <div className="p-16 text-center text-muted flex flex-col items-center justify-center gap-2 bg-surface rounded-[12px] border border-border">
        <RefreshCw size={24} className="animate-spin text-primary" />
        <p className="text-xs font-medium">Loading multi-branch pricing & stock matrix...</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-5 rounded-[12px] bg-danger/10 border border-danger/25 text-danger flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span>{(error as any)?.message || 'Failed to load branch matrix.'}</span>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  // Staff limited to some outlets only see (and change) their own outlets' columns
  const branches = (matrix?.branches || []).filter((b: any) => isBranchAllowed(b.id));
  const categories = matrix?.categories || [];
  const products = matrix?.products || [];
  const brandCurrency = matrix?.defaultCurrency || 'INR';

  if (branches.length === 0) {
    return (
      <div className="p-12 text-center bg-surface border border-dashed border-border rounded-[12px] space-y-3">
        <div className="w-12 h-12 mx-auto rounded-full bg-primary-soft text-primary-soft-text flex items-center justify-center">
          <Store size={22} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text">No Branches Created for This Brand</h3>
          <p className="text-xs text-muted max-w-sm mx-auto mt-1">
            Create physical branches to manage live stock availability and local price overrides across locations.
          </p>
        </div>
        {canCreateBranch && (
          <div className="pt-2">
            <Button variant="primary" size="sm" onClick={onAddBranchClick}>
              + Add First Branch Location
            </Button>
          </div>
        )}
      </div>
    );
  }

  // Only the outlet chosen in the top bar, or every outlet when 'ALL' (or it isn't in this matrix)
  const scopedBranches =
    scopeBranchId === 'ALL' ? [] : branches.filter((b: any) => b.id === scopeBranchId);
  const displayedBranches = scopedBranches.length > 0 ? scopedBranches : branches;

  // Compute filtered products based on search, category, and status filters
  const filteredProducts = products.filter((p: any) => {
    const matchesSearch =
      !searchQuery.trim() ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category?.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = !selectedCategoryFilter || p.categoryId === selectedCategoryFilter;

    // Check status against currently displayed branch(es)
    const activeBranchIds = new Set(displayedBranches.map((b: any) => b.id));
    const targetBranchProducts = (p.branchProducts || []).filter((bp: any) =>
      activeBranchIds.has(bp.branchId),
    );

    let matchesStatus = true;
    if (statusFilter === 'out_of_stock') {
      // Dish is out of stock in at least one of the displayed branches
      matchesStatus = targetBranchProducts.some((bp: any) => bp.isAvailable === false);
    } else if (statusFilter === 'price_overrides') {
      // Dish has a custom price override in at least one of the displayed branches
      matchesStatus = targetBranchProducts.some(
        (bp: any) => bp.priceOverride !== null && bp.priceOverride !== undefined,
      );
    }

    return matchesSearch && matchesCat && matchesStatus;
  });

  // Calculate in-stock count per branch
  const branchStockCounts: Record<string, number> = {};
  branches.forEach((b: any) => {
    let count = 0;
    products.forEach((p: any) => {
      const bp = (p.branchProducts || []).find((x: any) => x.branchId === b.id);
      if (!bp || bp.isAvailable) count++;
    });
    branchStockCounts[b.id] = count;
  });

  // Multi-select handlers
  const handleToggleSelectAll = () => {
    if (selectedDishIds.length === filteredProducts.length) {
      setSelectedDishIds([]);
    } else {
      setSelectedDishIds(filteredProducts.map((p: any) => p.id));
    }
  };

  const handleToggleSelectDish = (id: string) => {
    setSelectedDishIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // Bulk actions
  const handleBulkMarkStock = async (isAvailable: boolean) => {
    if (selectedDishIds.length === 0 || isBulkActing) return;
    setIsBulkActing(true);
    try {
      const targetBranches = displayedBranches;

      const promises: Promise<any>[] = [];
      for (const branch of targetBranches) {
        for (const productId of selectedDishIds) {
          promises.push(
            updateOverride({
              branchId: branch.id,
              productId,
              data: { isAvailable },
            }),
          );
        }
      }
      await Promise.all(promises);
      setSelectedDishIds([]);
    } finally {
      setIsBulkActing(false);
    }
  };

  const handleBulkSetPrice = async () => {
    if (selectedDishIds.length === 0 || isBulkActing) return;
    const cleanPrice = bulkPriceValue.trim() ? Number(bulkPriceValue) : null;
    setIsBulkActing(true);
    try {
      const targetBranches = displayedBranches;

      const promises: Promise<any>[] = [];
      for (const branch of targetBranches) {
        for (const productId of selectedDishIds) {
          promises.push(
            updateOverride({
              branchId: branch.id,
              productId,
              data: { priceOverride: cleanPrice },
            }),
          );
        }
      }
      await Promise.all(promises);
      setSelectedDishIds([]);
      setBulkPriceModalOpen(false);
      setBulkPriceValue('');
    } finally {
      setIsBulkActing(false);
    }
  };

  // Inline price save
  const handleSavePrice = async (branchId: string, productId: string) => {
    const num = tempPrice.trim() ? Number(tempPrice) : null;
    await updateOverride({
      branchId,
      productId,
      data: { priceOverride: num },
    });
    setEditingCell(null);
  };

  const priceText = (value: any, b: any) => formatPrice(value, b.currency || brandCurrency);

  const setCellStock = async (dish: any, b: any, next: boolean) => {
    const key = `${b.id}:${dish.id}`;
    if (key in savingCells) return;
    setSavingCells((prev) => ({ ...prev, [key]: next }));
    try {
      await updateOverride({ branchId: b.id, productId: dish.id, data: { isAvailable: next } });
      await refetch();
    } catch {
      // the hook shows the error
    } finally {
      setSavingCells((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  /** Stock switch for one dish at one branch; larger on phones */
  const renderSwitch = (dish: any, b: any, savedAvailable: boolean) => {
    const key = `${b.id}:${dish.id}`;
    const saving = key in savingCells;
    const isAvailable = saving ? savingCells[key] : savedAvailable;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isAvailable}
        aria-busy={saving || undefined}
        aria-label={`${dish.name} available at ${b.name}`}
        onClick={() => canToggleStock && void setCellStock(dish, b, !isAvailable)}
        disabled={!canToggleStock || saving}
        className={cn(
          'relative inline-flex h-7 w-12 md:h-5 md:w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
          !canToggleStock ? 'cursor-not-allowed opacity-60' : saving ? 'cursor-wait opacity-70' : 'cursor-pointer',
          isAvailable ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700',
        )}
        title={!canToggleStock ? 'Permission denied to toggle stock' : isAvailable ? 'Mark Sold Out' : 'Mark In Stock'}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-6 w-6 md:h-4 md:w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out',
            isAvailable ? 'translate-x-5 md:translate-x-4' : 'translate-x-0',
          )}
        />
      </button>
    );
  };

  /** Price at one branch: tap to set a branch price */
  const renderPrice = (dish: any, b: any, bp: any, isAvailable: boolean) => {
    if (!isAvailable) {
      return <span className="text-xs text-muted/70 italic font-medium">Out of stock</span>;
    }
    const hasOverride = bp?.priceOverride !== null && bp?.priceOverride !== undefined;
    const effectivePrice = hasOverride ? bp.priceOverride : dish.basePrice;
    const isEditingThisCell = editingCell?.branchId === b.id && editingCell?.productId === dish.id;
    const label = hasOverride ? (
      <span className="px-2 py-0.5 rounded-[5px] bg-primary-soft text-primary-soft-text font-bold text-xs border border-primary/20">
        {priceText(effectivePrice, b)}
      </span>
    ) : (
      <span className="font-bold text-xs text-text">{priceText(effectivePrice, b)}</span>
    );

    if (isEditingThisCell && canEditPrice) {
      return (
        <div className="flex items-center gap-1">
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            autoFocus
            aria-label={`Price at ${b.name}`}
            placeholder={String(dish.basePrice ?? '')}
            value={tempPrice}
            onChange={(e) => setTempPrice(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSavePrice(b.id, dish.id);
              if (e.key === 'Escape') setEditingCell(null);
            }}
            className="w-20 md:w-16 h-9 md:h-auto px-1.5 md:py-0.5 text-xs bg-surface border border-primary rounded font-bold"
          />
          <button
            type="button"
            aria-label="Save price"
            onClick={() => handleSavePrice(b.id, dish.id)}
            className="w-9 h-9 md:w-auto md:h-auto md:p-0.5 flex items-center justify-center text-emerald-600 cursor-pointer"
          >
            <Check size={15} />
          </button>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => setEditingCell(null)}
            className="w-9 h-9 md:w-auto md:h-auto md:p-0.5 flex items-center justify-center text-muted cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      );
    }
    if (!canEditPrice) return <div className="flex items-center gap-1 select-none">{label}</div>;
    return (
      <button
        type="button"
        onClick={() => {
          setEditingCell({ branchId: b.id, productId: dish.id });
          setTempPrice(hasOverride ? String(bp.priceOverride) : '');
        }}
        className="cursor-pointer group/price flex items-center gap-1 min-h-9 md:min-h-0"
        title="Click to override price"
        aria-label={`Change price at ${b.name}`}
      >
        {label}
        <Edit2 size={11} className="text-muted md:text-muted/0 md:group-hover/price:text-muted transition-opacity" />
      </button>
    );
  };

  return (
    <div className="space-y-3 md:space-y-4">
      {/* 1a. Phones: search and one filter button in a single row */}
      <div className="md:hidden flex items-center gap-2">
        <div className="relative flex-1 min-w-0 h-10">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <input
            type="search"
            aria-label="Filter dishes"
            placeholder="Search dishes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-full pl-9 pr-3 text-xs bg-surface border border-border rounded-[10px] text-text placeholder:text-muted focus:outline-none focus:border-primary"
          />
        </div>
        <button
          type="button"
          onClick={() => setIsFilterSheetOpen(true)}
          aria-label="Filters"
          className="relative w-10 h-10 shrink-0 rounded-[10px] border border-border bg-surface text-text flex items-center justify-center cursor-pointer"
        >
          <SlidersHorizontal size={17} />
          {(selectedCategoryFilter || statusFilter !== 'all') && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
          )}
        </button>
      </div>

      <Sheet isOpen={isFilterSheetOpen} onClose={() => setIsFilterSheetOpen(false)} title="Filter dishes" size="sm">
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text">Category</span>
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-[10px] border border-border bg-surface-2 text-text font-semibold"
            >
              <option value="">All categories</option>
              {categories.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-text">Show</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['out_of_stock', 'Out of stock'],
                  ['price_overrides', 'Own price'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={statusFilter === id}
                  onClick={() => setStatusFilter(id)}
                  className={cn(
                    'min-h-11 px-2 rounded-[10px] border text-xs font-semibold cursor-pointer',
                    statusFilter === id ? 'border-primary bg-primary/10 text-primary' : 'border-border text-text',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFilterSheetOpen(false)}
            className="w-full min-h-11 rounded-[10px] bg-primary text-white text-sm font-bold cursor-pointer"
          >
            Show {filteredProducts.length} {filteredProducts.length === 1 ? 'dish' : 'dishes'}
          </button>
        </div>
      </Sheet>

      {/* 1b. Larger screens: Filter Toolbar */}
      <div className="hidden md:flex flex-col gap-2 md:gap-2.5 p-2.5 md:p-3.5 rounded-[12px] bg-surface border border-border text-xs">
        <div className="flex items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-0 h-10 md:h-9">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
            />
            <input
              type="search"
              aria-label="Filter dishes"
              placeholder="Filter dishes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-full pl-8 pr-3 text-xs bg-surface-2 border border-border rounded-[8px] text-text placeholder:text-muted focus:outline-none focus:border-primary"
            />
          </div>

          {/* Category Dropdown */}
          <select
            aria-label="Filter by category"
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="h-10 md:h-9 px-3 rounded-[8px] border border-border bg-surface-2 text-text text-xs font-semibold focus:outline-none focus:border-primary cursor-pointer w-[170px] min-w-0 shrink-0"
          >
            <option value="">All categories</option>
            {categories.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Stock Filter Pills */}
        <div className="flex items-center pt-2 border-t border-border/60">
          <div
            role="group"
            aria-label="Show"
            className="inline-flex items-center p-0.5 rounded-[8px] bg-surface-2 border border-border h-9 overflow-x-auto scrollbar-none max-w-full"
          >
            {(
              [
                ['all', 'All'],
                ['out_of_stock', 'Out of stock'],
                ['price_overrides', 'Price overrides'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={statusFilter === id}
                onClick={() => setStatusFilter(id)}
                className={cn(
                  'h-full px-3 rounded-[6px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0',
                  statusFilter === id
                    ? 'bg-surface text-text font-bold shadow-2xs border border-border'
                    : 'text-muted hover:text-text',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Bulk Selection Bar (Shown when dishes are selected) */}
      {selectedDishIds.length > 0 && (
        <div className="sticky top-16 z-20 flex items-start sm:items-center justify-between gap-2 p-2.5 md:p-3 rounded-[10px] bg-primary-soft border border-primary/25 text-xs shadow-xs">
          <div className="flex items-center gap-2 md:gap-3 flex-wrap">
            <span className="font-bold text-primary-soft-text">
              {selectedDishIds.length} selected
            </span>
            <div className="flex items-center gap-1.5 md:gap-2 flex-wrap">
              {canToggleStock && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBulkMarkStock(true)}
                    disabled={isBulkActing}
                    className="min-h-9 md:min-h-0 px-3 py-1.5 rounded-[6px] bg-primary text-on-primary font-semibold hover:bg-primary-hover transition-colors cursor-pointer shadow-2xs"
                  >
                    Mark in stock
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkMarkStock(false)}
                    disabled={isBulkActing}
                    className="min-h-9 md:min-h-0 px-3 py-1.5 rounded-[6px] bg-surface border border-border text-text font-semibold hover:bg-surface-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    Mark out of stock
                  </button>
                </>
              )}
              {canEditPrice && (
                <button
                  type="button"
                  onClick={() => setBulkPriceModalOpen(true)}
                  disabled={isBulkActing}
                  className="min-h-9 md:min-h-0 px-3 py-1.5 rounded-[6px] bg-surface border border-border text-text font-semibold hover:bg-surface-2 transition-colors cursor-pointer shadow-2xs"
                >
                  Set price
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedDishIds([])}
            className="min-h-9 md:min-h-0 shrink-0 text-xs text-primary hover:underline font-semibold cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* 3a. Phones: one compact card per dish */}
      <div className="md:hidden space-y-1.5">
        {filteredProducts.length === 0 ? (
          <div className="p-8 text-center text-muted text-xs bg-surface border border-border rounded-[12px]">
            <UtensilsCrossed size={22} className="mx-auto mb-2 opacity-40" />
            No dishes found matching your filters.
          </div>
        ) : (
          filteredProducts.map((dish: any) => {
            const isChecked = selectedDishIds.includes(dish.id);
            const imageSrc = getMediaUrl(dish.imageUrl);
            const branchProductsMap = new Map<string, any>(
              (dish.branchProducts || []).map((bp: any) => [bp.branchId, bp]),
            );
            // With one branch shown, price and switch sit on the dish's own line
            const single = displayedBranches.length === 1 ? displayedBranches[0] : null;
            const singleBp = single ? branchProductsMap.get(single.id) : null;
            const singleAvailable = singleBp ? singleBp.isAvailable : true;
            return (
              <div
                key={dish.id}
                className={cn(
                  'rounded-[12px] border bg-surface px-2.5 py-2',
                  isChecked ? 'border-primary/40 bg-primary/5' : 'border-border',
                )}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => handleToggleSelectDish(dish.id)}
                    aria-label={`Select ${dish.name}`}
                    className="w-4 h-4 rounded text-primary border-border focus:ring-0 cursor-pointer shrink-0"
                  />
                  <span className="w-9 h-9 rounded-[8px] bg-primary-soft overflow-hidden shrink-0 flex items-center justify-center text-primary-soft-text font-bold text-xs">
                    {imageSrc ? (
                      <img src={imageSrc} alt="" className="w-full h-full object-cover" />
                    ) : (
                      dish.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-text truncate">{dish.name}</span>
                    <span className="block text-[11px] text-muted truncate">
                      {dish.category?.name || 'Uncategorized'}
                    </span>
                  </span>
                  {single && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {renderPrice(dish, single, singleBp, singleAvailable)}
                      {renderSwitch(dish, single, singleAvailable)}
                    </div>
                  )}
                </div>

                {!single && (
                  <div className="mt-1.5 divide-y divide-border/60 border-t border-border/60">
                    {displayedBranches.map((b: any) => {
                      const bp = branchProductsMap.get(b.id);
                      const isAvailable = bp ? bp.isAvailable : true;
                      return (
                        <div key={b.id} className="flex items-center justify-between gap-2 min-h-10">
                          <span className="text-xs font-semibold text-text truncate min-w-0">{b.name}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {renderPrice(dish, b, bp, isAvailable)}
                            {renderSwitch(dish, b, isAvailable)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 3b. Larger screens: the table, dish column stays visible while scrolling sideways */}
      <div className="hidden md:block bg-surface border border-border rounded-[12px] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-2/90 border-b border-border text-muted uppercase tracking-wider text-[11px] font-semibold">
                {/* Select All Checkbox + DISH */}
                <th className="py-3 px-4 min-w-[220px] sticky left-0 z-10 bg-surface-2">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      aria-label="Select all dishes"
                      checked={
                        filteredProducts.length > 0 &&
                        selectedDishIds.length === filteredProducts.length
                      }
                      onChange={handleToggleSelectAll}
                      className="w-4 h-4 rounded text-primary border-border focus:ring-0 cursor-pointer"
                    />
                    <span>DISH</span>
                  </div>
                </th>

                {/* CATEGORY */}
                <th className="py-3 px-3 min-w-[120px]">CATEGORY</th>

                {/* Branch Columns with in-stock counts */}
                {displayedBranches.map((b: any) => {
                  const inStock = branchStockCounts[b.id] ?? 0;
                  return (
                    <th key={b.id} className="py-3 px-4 min-w-[180px] border-l border-border">
                      <div className="flex flex-col">
                        <span className="text-text font-bold text-xs truncate max-w-[170px]">
                          {b.name.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-muted font-normal lowercase">
                          {inStock} of {products.length} in stock
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={2 + displayedBranches.length} className="p-12 text-center text-muted">
                    <UtensilsCrossed size={22} className="mx-auto mb-2 opacity-40" />
                    No dishes found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((dish: any) => {
                  const isChecked = selectedDishIds.includes(dish.id);
                  const imageSrc = getMediaUrl(dish.imageUrl);
                  const branchProductsMap = new Map<string, any>(
                    (dish.branchProducts || []).map((bp: any) => [bp.branchId, bp]),
                  );

                  return (
                    <tr
                      key={dish.id}
                      className={cn(
                        'group/row hover:bg-surface-2/40 transition-colors',
                        isChecked ? 'bg-primary/5' : '',
                      )}
                    >
                      {/* Checkbox + DISH Column */}
                      <td className="py-2.5 px-4 sticky left-0 z-10 bg-surface">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${dish.name}`}
                            checked={isChecked}
                            onChange={() => handleToggleSelectDish(dish.id)}
                            className="w-4 h-4 rounded text-primary border-border focus:ring-0 cursor-pointer shrink-0"
                          />

                          {/* Food Thumbnail */}
                          <div className="w-10 h-10 rounded-[8px] bg-primary-soft overflow-hidden shrink-0 flex items-center justify-center text-primary-soft-text font-bold text-xs shadow-2xs">
                            {imageSrc ? (
                              <img
                                src={imageSrc}
                                alt={dish.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span>{dish.name.slice(0, 1).toUpperCase()}</span>
                            )}
                          </div>

                          {/* Name + Base Price */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-text truncate max-w-[170px] text-xs">
                                {dish.name}
                              </span>
                            </div>
                            <span className="text-[11px] text-muted">
                              Base {formatPrice(dish.basePrice, brandCurrency)}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* CATEGORY Column */}
                      <td className="py-2.5 px-3">
                        <span className="text-xs text-text font-medium">
                          {dish.category?.name || 'Uncategorized'}
                        </span>
                      </td>

                      {/* BRANCH Columns */}
                      {displayedBranches.map((b: any) => {
                        const bp = branchProductsMap.get(b.id);
                        const isAvailable = bp ? bp.isAvailable : true;
                        return (
                          <td key={b.id} className="py-2.5 px-4 border-l border-border align-middle">
                            <div className="flex items-center gap-2.5">
                              {renderSwitch(dish, b, isAvailable)}
                              {renderPrice(dish, b, bp, isAvailable)}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom helper note */}
      <p className="text-[11px] text-muted">
        {displayedBranches.length === 1 && branches.length > 1
          ? `${products.length} dishes at ${displayedBranches[0].name}.`
          : `${products.length} dishes across ${branches.length} ${branches.length === 1 ? 'branch' : 'branches'}.`}{' '}
        Switch =
        available at that branch. An orange price means the branch overrides the base price.
      </p>

      {/* Bulk Price Override */}
      <Sheet
        isOpen={bulkPriceModalOpen}
        onClose={() => setBulkPriceModalOpen(false)}
        title={`Set price for ${selectedDishIds.length} ${selectedDishIds.length === 1 ? 'dish' : 'dishes'}`}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setBulkPriceModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" isLoading={isBulkActing} onClick={handleBulkSetPrice}>
              Apply price
            </Button>
          </div>
        }
      >
        <p className="text-xs text-muted mb-3">
          This price is used at the selected branch(es). Leave it blank to go back to the base price.
        </p>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-text">Price ({brandCurrency})</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="e.g. 180"
            value={bulkPriceValue}
            onChange={(e) => setBulkPriceValue(e.target.value)}
            className="w-full h-10 px-3 text-xs bg-surface-2 border border-border rounded-[8px] focus:outline-none focus:border-primary font-bold text-text"
          />
        </label>
      </Sheet>
    </div>
  );
};
