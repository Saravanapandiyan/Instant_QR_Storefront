import { ImageSearchService } from './image-search.service';

const service: any = Object.create(ImageSearchService.prototype);
const found = (key: string) => ({ key });
const matched = (url: string) => ({ imageStatus: 'matched', imageUrl: url, imageCandidates: [], imageCredit: { name: 'x' } });

describe('stock photos stay distinct between dishes', () => {
  it('the first dish keeps a shared photo, the others are left without one', () => {
    const results = new Map<string, any>([
      ['fried rice', matched('a.jpg')],
      ['gobi rice', matched('a.jpg')],
      ['paneer rice', matched('b.jpg')],
      ['veg rice', matched('a.jpg')],
    ]);
    service.keepPhotosDistinct(['fried rice', 'gobi rice', 'paneer rice', 'veg rice'].map(found), results);
    expect(results.get('fried rice').imageUrl).toBe('a.jpg');
    expect(results.get('paneer rice').imageUrl).toBe('b.jpg');
    for (const key of ['gobi rice', 'veg rice']) {
      expect(results.get(key)).toMatchObject({ imageStatus: 'unmatched', imageUrl: '' });
    }
  });

  it('treats the same photo with different tracking parameters as the same', () => {
    const results = new Map<string, any>([
      ['gobi rice', matched('https://images.unsplash.com/photo-1?ixid=aaa&w=480&h=320')],
      ['paneer rice', matched('https://images.unsplash.com/photo-1?ixid=bbb&w=480&h=320')],
    ]);
    service.keepPhotosDistinct([found('gobi rice'), found('paneer rice')], results);
    expect(results.get('paneer rice').imageUrl).toBe('');
  });

  it('dishes that already have no photo are untouched', () => {
    const none = { imageStatus: 'unmatched', imageUrl: '', imageCandidates: [] };
    const results = new Map<string, any>([['a', none], ['b', none]]);
    service.keepPhotosDistinct([found('a'), found('b')], results);
    expect(results.get('a')).toBe(none);
  });
});
