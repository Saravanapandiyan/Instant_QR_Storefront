import React, { useEffect, useState } from 'react';
import {
  Upload,
  Loader2,
  Trash2,
  Plus,
  RefreshCw,
  X,
  Check,
  ChefHat,
  Store,
  Image as ImageIcon,
  Camera,
  Pencil,
} from 'lucide-react';
import { quickSetupApi, type MenuCategory, type MenuItem } from '../../quick-setup/api/quickSetupApi';
import { DishPhotoPicker } from '../../ai-images/DishPhotoPicker';
import { DishThumb, PhotoBadge } from '../../ai-images/DishThumb';
import { AiGenerateBar, MissingPriceNotice } from '../../ai-images/AiGenerateBar';
import { aiImageLimit, useAiImageOptions } from '../../ai-images/hooks';
import { countAiImages, prepareImported, toImportPayload } from '../../ai-images/importPhotos';
import { useQuery } from '@tanstack/react-query';
import { getProducts } from '../api/menu-api';
import { toast, Button } from '../../../components/ui';
import { closeOnBackdrop } from '../../../lib/backdrop';
import type { Restaurant } from '@instant-qr/shared-types';

interface AiMenuImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  restaurants: Restaurant[];
  defaultRestaurantId?: string;
}

export const AiMenuImportModal: React.FC<AiMenuImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  restaurants,
  defaultRestaurantId,
}) => {
  const [selectedRestaurantId, setSelectedRestaurantId] = useState(
    defaultRestaurantId || (restaurants[0]?.id ?? ''),
  );
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadText, setUploadText] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStepIndex, setUploadStepIndex] = useState(1);
  const [isSaving, setIsSaving] = useState(false);

  // Edit Dish Modal State
  const [editingDish, setEditingDish] = useState<{
    catIndex: number;
    itemIndex: number;
    item: MenuItem;
    targetCategory: string;
  } | null>(null);
  const [isRegeneratingEditDesc, setIsRegeneratingEditDesc] = useState(false);
  // Open photo picker: a dish in the list, or the one in the edit popup
  const [photoTarget, setPhotoTarget] = useState<{ cIdx: number; dIdx: number } | 'edit' | null>(null);

  const aiOptions = useAiImageOptions(selectedRestaurantId, isOpen && Boolean(selectedRestaurantId));
  const { data: existingDishes } = useQuery({
    queryKey: ['ai-import-existing', selectedRestaurantId],
    queryFn: () => getProducts(selectedRestaurantId),
    enabled: isOpen && Boolean(selectedRestaurantId),
    staleTime: 0,
  });

  // A dish already in the same category is skipped unless the owner ticks it
  const existingNames = new Set(
    (existingDishes || []).map((p) => `${p.name}|${p.category?.name || ''}`.trim().toLowerCase()),
  );
  const isDuplicate = (category: string, name: string) =>
    existingNames.has(`${name.trim()}|${category}`.toLowerCase());
  const importable = categories
    .map((c) => ({
      ...c,
      items: c.items.filter((i) => i.allowDuplicate || !isDuplicate(c.name, i.name)),
    }))
    .filter((c) => c.items.length > 0);
  const importCount = importable.reduce((sum, c) => sum + c.items.length, 0);

  // Each time it opens, import into the restaurant chosen on the page (not the one picked last time)
  useEffect(() => {
    if (isOpen) setSelectedRestaurantId(defaultRestaurantId || (restaurants[0]?.id ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultRestaurantId]);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';

    try {
      setIsUploading(true);
      setUploadProgress(15);
      setUploadStepIndex(1);
      setUploadText('Uploading menu photo & preparing analysis...');

      const t1 = setTimeout(() => {
        setUploadProgress(45);
        setUploadStepIndex(2);
        setUploadText('Smart AI scanning dishes, sections & prices...');
      }, 600);

      const t2 = setTimeout(() => {
        setUploadProgress(80);
        setUploadStepIndex(3);
        setUploadText('Crafting appetizing descriptions & pairing food photos...');
      }, 1800);

      const response = await quickSetupApi.importMenuFile(file);

      clearTimeout(t1);
      clearTimeout(t2);

      setUploadProgress(100);
      setUploadStepIndex(4);
      setUploadText('Menu extracted successfully!');

      if (response?.categories && response.categories.length > 0) {
        setTimeout(() => {
          setCategories(prepareImported(response.categories));
          setIsUploading(false);
          setUploadProgress(0);
          toast.success(`Extracted ${response.categories.length} categories!`);
        }, 400);
      } else {
        setIsUploading(false);
        setUploadProgress(0);
        toast.error('No menu items found. Please try another photo.');
      }
    } catch (err: any) {
      setIsUploading(false);
      setUploadProgress(0);
      toast.error(err.message || 'AI extraction failed.');
    }
  };

  const handleSaveEditedDish = () => {
    if (!editingDish) return;
    const { catIndex, itemIndex, item, targetCategory } = editingDish;

    if (!item.name.trim()) {
      toast.error('Dish name cannot be empty');
      return;
    }
    if (!(Number(item.price) > 0)) {
      toast.error('Enter a price above 0 for this dish');
      return;
    }

    setCategories((prev) => {
      const updated = [...prev];
      const currentCat = updated[catIndex];

      if (currentCat && currentCat.name === targetCategory) {
        updated[catIndex].items[itemIndex] = { ...item };
        return updated;
      }

      if (updated[catIndex]?.items) {
        updated[catIndex].items.splice(itemIndex, 1);
      }
      let targetCatObj = updated.find((c) => c.name.toLowerCase() === targetCategory.toLowerCase());
      if (!targetCatObj) {
        targetCatObj = { name: targetCategory, items: [] };
        updated.push(targetCatObj);
      }
      targetCatObj.items.push({ ...item });
      return updated;
    });

    toast.success(`Updated "${item.name}"`);
    setEditingDish(null);
  };

  const handleRegenerateDescription = async (cIdx: number, dIdx: number, dishName: string) => {
    try {
      const res = await quickSetupApi.generateDescription(dishName);
      if (res.description) {
        setCategories((prev) => {
          const updated = [...prev];
          updated[cIdx].items[dIdx].description = res.description;
          return updated;
        });
        toast.success('Generated new description!');
      }
    } catch (e) {
      toast.error('Failed to regenerate description');
    }
  };

  const handleSaveToMenu = async () => {
    if (!selectedRestaurantId) {
      toast.error('Please select a restaurant concept');
      return;
    }
    if (importable.length === 0) {
      toast.error('No new items to import. Upload a menu or tick the dishes already in the menu.');
      return;
    }
    const unpriced = importable.flatMap((c) => c.items.filter((i) => !(Number(i.price) > 0)).map((i) => i.name));
    if (unpriced.length > 0) {
      toast.error(
        `Set a price above 0 for: ${unpriced.slice(0, 5).join(', ')}${unpriced.length > 5 ? ` and ${unpriced.length - 5} more` : ''}.`,
        'Missing prices',
      );
      return;
    }

    try {
      setIsSaving(true);
      const res = await quickSetupApi.bulkImportToConcept(
        selectedRestaurantId,
        toImportPayload(importable, Boolean(aiOptions?.enabled)),
      );
      toast.success(res.message || 'Menu imported successfully!');
      if (res.aiImages?.message) toast.success(res.aiImages.message);
      // The modal stays mounted, so clear the list to prevent a second import
      setCategories([]);
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err.message || 'Failed to import menu items');
    } finally {
      setIsSaving(false);
    }
  };

  const totalDishes = categories.reduce((acc, c) => acc + c.items.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 bg-black/60 backdrop-blur-sm md:overflow-y-auto" {...closeOnBackdrop(onClose, !isUploading && !isSaving)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI Menu Import"
        className="relative w-full md:max-w-3xl bg-surface border border-border rounded-t-2xl md:rounded-2xl shadow-2xl overflow-hidden md:my-auto flex flex-col max-h-[92dvh] md:max-h-[90vh]"
      >
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-border bg-surface-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-text">AI Menu Import</h2>
              <p className="text-xs text-muted">
                Upload a paper menu photo to auto-extract dishes with descriptions & photos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-1.5 md:mr-0 md:w-auto md:h-auto shrink-0 flex items-center justify-center text-muted hover:text-text p-1.5 rounded-lg hover:bg-surface cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-5">
          {/* Concept Selector */}
          <div>
            <label className="block text-xs font-semibold text-text uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-primary" /> Target Restaurant Concept
            </label>
            <select
              value={selectedRestaurantId}
              onChange={(e) => setSelectedRestaurantId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-text text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.defaultCurrency || 'INR'})
                </option>
              ))}
            </select>
          </div>

          {/* Dynamic AI Upload & Progress Zone */}
          {isUploading ? (
            <div className="p-5 rounded-2xl border-2 border-primary/40 bg-primary/5 text-center space-y-3.5 animate-in fade-in duration-300">
              <div className="flex items-center justify-between text-xs font-bold text-text">
                <span className="flex items-center gap-2 text-primary">
                  {uploadText}
                </span>
                <span className="text-primary font-mono text-sm font-black">{uploadProgress}%</span>
              </div>

              {/* Animated Progress Bar */}
              <div className="w-full h-2.5 bg-surface rounded-full overflow-hidden border border-primary/20 shadow-inner">
                <div
                  className="h-full bg-gradient-to-r from-primary via-amber-500 to-emerald-500 rounded-full transition-all duration-500 ease-out shadow-sm"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>

              {/* Multi-Step Checklist */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-left">
                <div
                  className={`p-2 rounded-lg border text-[11px] transition-all ${
                    uploadStepIndex >= 1
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'border-border bg-surface text-muted'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {uploadStepIndex > 1 ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Camera className="w-3 h-3 animate-pulse text-primary" />
                    )}
                    <span>1. Upload Menu</span>
                  </div>
                  <p className="text-[9px] text-muted">File received & prepped</p>
                </div>

                <div
                  className={`p-2 rounded-lg border text-[11px] transition-all ${
                    uploadStepIndex >= 2
                      ? uploadStepIndex > 2
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'border-primary/40 bg-primary/10 text-primary font-semibold ring-1 ring-primary/30'
                      : 'border-border bg-surface text-muted'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {uploadStepIndex > 2 ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : uploadStepIndex === 2 ? (
                      <Loader2 className="w-3 h-3 animate-spin text-primary" />
                    ) : (
                      <span className="w-3 h-3 rounded-full border border-muted inline-block" />
                    )}
                    <span>2. Scan & Extract</span>
                  </div>
                  <p className="text-[9px] text-muted">Dishes, sections & prices</p>
                </div>

                <div
                  className={`p-2 rounded-lg border text-[11px] transition-all ${
                    uploadStepIndex >= 3
                      ? uploadStepIndex >= 4
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'border-primary/40 bg-primary/10 text-primary font-semibold ring-1 ring-primary/30'
                      : 'border-border bg-surface text-muted'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {uploadStepIndex >= 4 ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : uploadStepIndex === 3 ? (
                      <Loader2 className="w-3 h-3 animate-spin text-primary" />
                    ) : (
                      <span className="w-3 h-3 rounded-full border border-muted inline-block" />
                    )}
                    <span>3. Copy & Photos</span>
                  </div>
                  <p className="text-[9px] text-muted">Gourmet imagery & descriptions</p>
                </div>
              </div>
            </div>
          ) : (
            /* PWA Mobile Camera Capture + File Upload Zone */
            <div className="p-5 border-2 border-dashed border-primary/30 hover:border-primary/60 rounded-2xl bg-primary/5 text-center transition-all space-y-3.5">

              <div>
                <span className="text-sm font-bold text-text block">Digitize Restaurant Menu with AI</span>
                <p className="text-xs text-muted max-w-sm mx-auto mt-0.5">
                  Smart AI automatically reads dishes, extracts prices, and pairs delicious food photography.
                </p>
              </div>

              {/* Dual Mobile PWA Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 max-w-md mx-auto">
                {/* 1. Camera Capture (Mobile) */}
                <input
                  type="file"
                  id="ai-camera-modal-upload"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <label
                  htmlFor="ai-camera-modal-upload"
                  className="w-full sm:w-auto flex-1 cursor-pointer flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white font-bold text-xs shadow-md hover:bg-primary/90 transition-all active:scale-95"
                >
                  <Camera className="w-4 h-4" />
                  <span>Take Menu Photo</span>
                </label>

                {/* 2. File / PDF Upload */}
                <input
                  type="file"
                  id="ai-menu-page-upload"
                  accept="image/*,application/pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <label
                  htmlFor="ai-menu-page-upload"
                  className="w-full sm:w-auto flex-1 cursor-pointer flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-surface text-text hover:bg-surface-2 font-semibold text-xs shadow-sm transition-all active:scale-95"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload File / PDF</span>
                </label>
              </div>
            </div>
          )}

          {/* Extracted Dishes Preview */}
          {categories.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5 text-primary" /> Extracted Items ({totalDishes} dishes in{' '}
                  {categories.length} categories)
                </span>
              </div>

              <MissingPriceNotice categories={categories} />
              <AiGenerateBar categories={categories} options={aiOptions} onChange={setCategories} />

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {categories.map((cat, cIdx) => (
                  <div key={cIdx} className="p-3.5 rounded-xl border border-border bg-surface-2 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-text">
                        {cat.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCategories(categories.filter((_, i) => i !== cIdx))}
                        className="text-muted hover:text-danger text-xs p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {cat.items.map((dish, dIdx) => (
                        <div
                          key={dIdx}
                          className="p-2.5 rounded-lg border border-border bg-surface flex gap-2.5 items-start"
                        >
                          <DishThumb
                              item={dish}
                              size="w-12 h-12"
                              onClick={() => setPhotoTarget({ cIdx, dIdx })}
                            />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-xs text-text truncate">{dish.name}</span>
                              <span className="text-xs font-bold text-primary">₹{dish.price}</span>
                            </div>
                            <p className="text-[10px] text-muted line-clamp-1">{dish.description}</p>
                            <PhotoBadge item={dish} />
                            {isDuplicate(cat.name, dish.name) && (
                              <label className="flex items-center gap-1 text-[9px] font-bold text-amber-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(dish.allowDuplicate)}
                                  onChange={(e) =>
                                    setCategories((prev) =>
                                      prev.map((c, ci) =>
                                        ci !== cIdx
                                          ? c
                                          : {
                                              ...c,
                                              items: c.items.map((i, di) =>
                                                di !== dIdx ? i : { ...i, allowDuplicate: e.target.checked },
                                              ),
                                            },
                                      ),
                                    )
                                  }
                                />
                                Already in menu. Import anyway
                              </label>
                            )}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingDish({
                                    catIndex: cIdx,
                                    itemIndex: dIdx,
                                    item: { ...dish },
                                    targetCategory: cat.name,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded border border-primary/30 bg-primary/10 text-primary text-[9px] font-bold hover:bg-primary/20 flex items-center gap-1 transition-colors"
                              >
                                <Pencil className="w-2 h-2" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerateDescription(cIdx, dIdx, dish.name)}
                                className="text-[9px] text-muted hover:text-text flex items-center gap-1"
                              >
                                <RefreshCw className="w-2 h-2" /> Desc
                              </button>
                              <button
                                type="button"
                                onClick={() => setPhotoTarget({ cIdx, dIdx })}
                                className="text-[9px] text-muted hover:text-text flex items-center gap-1"
                              >
                                <ImageIcon className="w-2 h-2" /> Photo
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4 border-t border-border bg-surface-2 flex items-center justify-between gap-2 sm:gap-0">
          <Button variant="ghost" size="sm" onClick={onClose} className="h-11 md:h-8">
            Cancel
          </Button>

          {countAiImages(categories) > 0 && (
            <p className="hidden sm:block flex-1 min-w-0 mx-4 text-[11px] leading-snug text-muted">
              {countAiImages(categories)} dish photo(s) will be made by AI in the background. You do not have to wait;
              they appear on your menu when ready.
            </p>
          )}

          <Button
            variant="primary"
            size="sm"
            disabled={isSaving || importCount === 0}
            onClick={handleSaveToMenu}
            className="h-11 md:h-8 flex-1 sm:flex-none"
            icon={isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          >
            {isSaving ? 'Importing Dishes...' : `Import ${importCount} Dishes to Concept`}
          </Button>
        </div>
      </div>

      {/* Edit Dish Modal */}
      {editingDish && (
        <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200" {...closeOnBackdrop(() => setEditingDish(null), !isRegeneratingEditDesc)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Dish Details"
            className="bg-surface border border-border rounded-t-2xl md:rounded-2xl shadow-2xl md:max-w-md w-full overflow-hidden flex flex-col max-h-[92dvh] md:max-h-[90dvh] md:p-5 md:space-y-4"
          >
            <div className="shrink-0 flex items-center justify-between border-b border-border px-5 pt-4 pb-3 md:px-0 md:pt-0">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Pencil className="w-3.5 h-3.5" />
                </div>
                <h4 className="text-sm font-bold text-text">Edit Dish Details</h4>
              </div>
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                aria-label="Close"
                className="w-10 h-10 -mr-2 md:mr-0 md:w-auto md:h-auto flex items-center justify-center text-muted hover:text-text p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 md:p-0 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                    Dish Name *
                  </label>
                  <input
                    type="text"
                    value={editingDish.item.name}
                    onChange={(e) =>
                      setEditingDish({
                        ...editingDish,
                        item: { ...editingDish.item, name: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-surface text-text text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mt-2 mb-1">
                    English name
                  </label>
                  <input
                    type="text"
                    value={editingDish.item.nameEn || ''}
                    placeholder="Same as above if already English"
                    onChange={(e) =>
                      setEditingDish({
                        ...editingDish,
                        item: { ...editingDish.item, nameEn: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-surface text-text text-xs focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editingDish.item.price}
                    onChange={(e) =>
                      setEditingDish({
                        ...editingDish,
                        item: { ...editingDish.item, price: Number(e.target.value) || 0 },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-surface text-text text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary/50 text-right"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Category
                </label>
                <select
                  value={editingDish.targetCategory}
                  onChange={(e) =>
                    setEditingDish({ ...editingDish, targetCategory: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-surface text-text text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                  {categories.map((c, i) => (
                    <option key={i} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Description
                  </label>
                  <button
                    type="button"
                    disabled={isRegeneratingEditDesc}
                    onClick={async () => {
                      try {
                        setIsRegeneratingEditDesc(true);
                        const res = await quickSetupApi.generateDescription(
                          editingDish.item.name,
                          editingDish.targetCategory,
                        );
                        if (res?.description) {
                          setEditingDish({
                            ...editingDish,
                            item: { ...editingDish.item, description: res.description },
                          });
                          toast.success('Generated new description!');
                        }
                      } catch (e) {
                        toast.error('Failed to generate description');
                      } finally {
                        setIsRegeneratingEditDesc(false);
                      }
                    }}
                    className="text-[9px] text-primary hover:underline flex items-center gap-1 font-semibold"
                  >
                    {isRegeneratingEditDesc && (
                      <Loader2 className="w-2.5 h-2.5 animate-spin text-primary" />
                    )}
                    AI Rewrite
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={editingDish.item.description}
                  onChange={(e) =>
                    setEditingDish({
                      ...editingDish,
                      item: { ...editingDish.item, description: e.target.value },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-surface text-text text-xs leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                  Dish Photo
                </label>
                <div className="flex items-center gap-2.5 p-2 rounded-xl border border-border bg-surface-2">
                  <DishThumb item={editingDish.item} size="w-14 h-14" onClick={() => setPhotoTarget('edit')} />
                  <div className="flex-1 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setPhotoTarget('edit')}
                      className="px-3 py-1.5 rounded-lg bg-surface border border-border hover:bg-surface-2 text-text text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                    >
                      <RefreshCw className="w-3 h-3 text-primary" />
                      Choose or generate photo
                    </button>
                    <PhotoBadge item={editingDish.item} />
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-0 md:pb-0 md:pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                className="min-h-11 md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold text-muted hover:text-text hover:bg-surface-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditedDish}
                className="min-h-11 md:min-h-0 flex-1 md:flex-none justify-center px-4 py-1.5 rounded-lg bg-primary text-white text-xs font-bold shadow hover:bg-primary/90 flex items-center gap-1"
              >
                <Check className="w-3 h-3" /> Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
      {photoTarget &&
        (() => {
          const dish =
            photoTarget === 'edit'
              ? editingDish?.item
              : categories[photoTarget.cIdx]?.items[photoTarget.dIdx];
          if (!dish) return null;
          const category =
            photoTarget === 'edit'
              ? editingDish!.targetCategory
              : categories[photoTarget.cIdx].name;
          return (
            <DishPhotoPicker
              dishName={dish.name}
              category={category}
              currentUrl={dish.imageUrl}
              initialCandidates={dish.candidatesFor === dish.name ? dish.imageCandidates : undefined}
              aiSelected={Boolean(dish.generateImage)}
              aiOptions={aiOptions}
              canSelectAi={countAiImages(categories) < aiImageLimit(aiOptions)}
              onClose={() => setPhotoTarget(null)}
              onChoose={({ file: _file, ...choice }) => {
                const photo = { imageCredit: undefined, ...choice };
                if (photoTarget === 'edit') {
                  setEditingDish((prev) => prev && { ...prev, item: { ...prev.item, ...photo } });
                  return;
                }
                const { cIdx, dIdx } = photoTarget;
                setCategories((prev) =>
                  prev.map((c, ci) =>
                    ci !== cIdx
                      ? c
                      : { ...c, items: c.items.map((i, di) => (di !== dIdx ? i : { ...i, ...photo })) },
                  ),
                );
              }}
            />
          );
        })()}
    </div>
  );
};
