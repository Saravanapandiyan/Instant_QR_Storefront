import { AiService, parsePrice } from './ai.service';

// Only the pure helpers are needed, so no dependencies are built
const service: any = Object.create(AiService.prototype);

describe('menu import keeps the original language and adds English', () => {
  it('carries the English fields through normalisation', () => {
    const out = service.normalizeMenuCategories({
      categories: [
        {
          name: 'சூப்',
          nameEn: 'Soups',
          items: [{ name: 'ஆட்டுக்கால் சூப்', nameEn: 'Aattukal Soup', price: 120, description: 'மிளகு சூப்', descriptionEn: 'Pepper soup' }],
        },
      ],
    });
    expect(out[0]).toMatchObject({ name: 'சூப்', nameEn: 'Soups' });
    expect(out[0].items[0]).toMatchObject({ name: 'ஆட்டுக்கால் சூப்', nameEn: 'Aattukal Soup', descriptionEn: 'Pepper soup' });
  });

  it('saves the English as the English translation', () => {
    expect(service.englishTranslation('ஆட்டுக்கால் சூப்', 'Aattukal Soup', 'மிளகு சூப்', 'Pepper soup')).toEqual({
      en: { name: 'Aattukal Soup', description: 'Pepper soup' },
    });
  });

  it('saves no translation when the menu is already English', () => {
    expect(service.englishTranslation('Pongal', 'pongal')).toBeUndefined();
    expect(service.englishTranslation('Pongal', '')).toBeUndefined();
    expect(service.englishTranslation('Pongal')).toBeUndefined();
  });

  it('an old-style menu without English fields still works', () => {
    const out = service.normalizeMenuCategories([{ name: 'Starters', items: [{ name: 'Soup', price: 50 }] }]);
    expect(out[0].items[0].nameEn).toBe('');
  });
});

describe('prices are read in any written form', () => {
  it.each([
    [40, 40],
    ['40', 40],
    ['₹ 60', 60],
    ['Rs. 85.50', 85.5],
    ['120/-', 120],
    ['௪௦', 40],
    ['१५०', 150],
    ['30 / 50', 30],
    ['1,250', 1250],
    ['', 0],
    [null, 0],
    ['n/a', 0],
    [-5, 0],
  ])('%p becomes %p', (input, expected) => {
    expect(parsePrice(input)).toBe(expected);
  });

  it('keeps the price while normalising a menu', () => {
    const out = (Object.create(AiService.prototype) as any).normalizeMenuCategories({
      categories: [{ name: 'Rice', items: [{ name: 'Veg Rice', price: '₹90' }, { name: 'Fried Rice', cost: '௯௫' }] }],
    });
    expect(out[0].items.map((i: any) => i.price)).toEqual([90, 95]);
  });
});

import { buildDishPrompt, englishOf } from './images/task.types';

describe('AI photo prompt uses English for dishes in other languages', () => {
  it('uses the English name and description and never sends local script', () => {
    const prompt = buildDishPrompt('filter காபி', 'மாலை', 'பாரம்பரியமான பில்டர் காபி.', {
      name: 'Filter Coffee',
      category: 'Evening',
      description: 'Traditional South Indian filter coffee.',
    });
    expect(prompt).toContain('"Filter Coffee"');
    expect(prompt).toContain('"Evening" section');
    expect(prompt).toContain('Traditional South Indian filter coffee');
    expect(prompt).not.toMatch(/\p{Script=Tamil}/u);
    expect(prompt).toMatch(/No text, no lettering/);
  });

  it('a visual description from Gemini leads the prompt', () => {
    const visual = 'Shredded flatbread stir-fried with onions, carrots and curry leaves, served on a steel plate with raita';
    const prompt = buildDishPrompt('VEG கொத்து புரோட்டா', 'இரவு', undefined, { name: 'Veg Kothu Parotta' }, visual);
    expect(prompt.startsWith(visual)).toBe(true);
    expect(prompt).not.toMatch(/\p{Script=Tamil}/u);
    expect(prompt.length).toBeLessThanOrEqual(2000);
  });

  it('an English dish is unchanged', () => {
    expect(buildDishPrompt('Masala Dosa', 'Breakfast')).toContain('"Masala Dosa"');
  });

  it('reads the saved English translation', () => {
    expect(englishOf({ en: { name: 'Ragi Milk', description: 'Finger millet drink' } })).toEqual({ name: 'Ragi Milk', description: 'Finger millet drink' });
    expect(englishOf(null)).toEqual({});
  });
});
