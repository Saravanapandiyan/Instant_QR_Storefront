import type { MenuCategory, MenuItem } from '../quick-setup/api/quickSetupApi';

/** Dishes with the same name and category share one generated image */
const groupKey = (category: string, item: MenuItem) =>
  `${item.name.trim()}|${category}`.toLowerCase();

export function countAiImages(categories: MenuCategory[]): number {
  const keys = new Set<string>();
  categories.forEach((c) =>
    c.items.forEach((i) => i.generateImage && keys.add(groupKey(c.name, i))),
  );
  return keys.size;
}

export function needsPhoto(item: MenuItem): boolean {
  return !item.imageUrl || item.imageStatus === 'unverified';
}

/** Ticks unmatched dishes, in menu order, until the limit is reached */
export function selectUnmatched(categories: MenuCategory[], limit: number): MenuCategory[] {
  const keys = new Set<string>();
  categories.forEach((c) =>
    c.items.forEach((i) => i.generateImage && keys.add(groupKey(c.name, i))),
  );
  return categories.map((c) => ({
    ...c,
    items: c.items.map((item) => {
      if (item.imageUrl || item.generateImage) return item;
      const key = groupKey(c.name, item);
      if (!keys.has(key) && keys.size >= limit) return item;
      keys.add(key);
      return { ...item, generateImage: true };
    }),
  }));
}

export function clearAiSelection(categories: MenuCategory[]): MenuCategory[] {
  return categories.map((c) => ({
    ...c,
    items: c.items.map((item) => ({ ...item, generateImage: false })),
  }));
}

/** Remembers which name the photo suggestions belong to */
export function prepareImported(categories: MenuCategory[]): MenuCategory[] {
  return categories.map((c) => ({
    ...c,
    items: c.items.map((item) => ({ ...item, candidatesFor: item.name })),
  }));
}

/** Keeps only the fields the API accepts (it rejects unknown ones) */
export function toImportPayload(categories: MenuCategory[], allowAi: boolean): MenuCategory[] {
  return categories.map((c) => ({
    name: c.name,
    nameEn: c.nameEn || undefined,
    items: c.items.map((item) => ({
      name: item.name,
      nameEn: item.nameEn || undefined,
      descriptionEn: item.descriptionEn || undefined,
      price: item.price,
      description: item.description,
      imageUrl: item.imageUrl || '',
      imageCredit: item.imageCredit,
      generateImage: allowAi && Boolean(item.generateImage),
      allowDuplicate: item.allowDuplicate,
    })),
  }));
}
