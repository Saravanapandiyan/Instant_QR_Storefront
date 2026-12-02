import React from 'react';
import { AlertCircle, ImageOff, X } from 'lucide-react';
import type { MenuCategory } from '../quick-setup/api/quickSetupApi';
import type { AiImageOptions } from './aiImagesApi';
import { aiImageLimit, describeAiLimits } from './hooks';
import { clearAiSelection, countAiImages, selectUnmatched } from './importPhotos';

/** Import review: dishes still without a photo, and a one-click choice to have AI make them */
export const AiGenerateBar: React.FC<{
  categories: MenuCategory[];
  options?: AiImageOptions;
  onChange: (categories: MenuCategory[]) => void;
}> = ({ categories, options, onChange }) => {
  const items = categories.flatMap((c) => c.items);
  const unmatched = items.filter((i) => !i.imageUrl && !i.generateImage).length;
  const selected = countAiImages(categories);
  const withoutPhoto = unmatched + selected;
  if (items.length === 0 || withoutPhoto === 0) return null;

  if (!options?.enabled) {
    return (
      <div className="p-3 rounded-xl border border-border bg-surface-2 flex items-center gap-2.5 text-xs text-muted">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>
          <strong className="text-text">{withoutPhoto} dish(es) have no photo.</strong> Click a photo box to pick or
          upload one.
        </span>
      </div>
    );
  }

  const limit = aiImageLimit(options);
  const canAdd = Math.max(0, Math.min(unmatched, limit - selected));
  const allCovered = unmatched === 0;

  return (
    <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text">
            {withoutPhoto} {withoutPhoto === 1 ? 'dish has' : 'dishes have'} no photo
          </p>
          <p className="text-xs text-muted leading-relaxed">
            {allCovered
              ? `AI will make a photo for ${selected === 1 ? 'it' : 'each of them'} once you finish. You can carry on meanwhile.`
              : 'Let AI make the missing photos. It happens in the background after you finish, so you can carry on.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canAdd > 0 && (
          <button
            type="button"
            onClick={() => onChange(selectUnmatched(categories, limit))}
            className="px-3.5 py-2 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer hover:opacity-90"
          >
            {selected > 0 ? `Add ${canAdd} more` : `Make ${canAdd} ${canAdd === 1 ? 'photo' : 'photos'} with AI`}
          </button>
        )}
        {selected > 0 && (
          <span className="px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-bold">
            {selected} chosen for AI
          </span>
        )}
        {selected > 0 && (
          <button
            type="button"
            onClick={() => onChange(clearAiSelection(categories))}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-muted hover:text-text flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      <p className="text-[11px] text-muted">
        {describeAiLimits(options)}.
        {unmatched > canAdd && selected + canAdd >= limit && ` Only ${limit} can be made in one go; add the rest later from the Menu page.`}
      </p>
    </div>
  );
};

/** Dishes still at 0: the AI could not read a price, so the owner needs to type one */
export const MissingPriceNotice: React.FC<{ categories: MenuCategory[] }> = ({ categories }) => {
  const items = categories.flatMap((c) => c.items);
  const missing = items.filter((i) => !(Number(i.price) > 0)).length;
  if (missing === 0) return null;
  const all = missing === items.length;
  return (
    <div role="status" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-start gap-2.5 text-xs">
      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
      <p className="text-text leading-relaxed">
        <strong>{all ? 'No prices were found on this menu.' : `${missing} ${missing === 1 ? 'dish has' : 'dishes have'} no price.`}</strong>{' '}
        <span className="text-muted">
          {all
            ? 'Prices written in local digits or far from the dish name can be missed. '
            : ''}
          Click Edit on a dish and type its price before you continue.
        </span>
      </p>
    </div>
  );
};
