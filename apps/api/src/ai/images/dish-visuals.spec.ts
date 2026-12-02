jest.mock('../gemini.client', () => ({ callGemini: jest.fn() }));
import { callGemini } from '../gemini.client';
import { DishVisualsService } from './dish-visuals.service';

const reply = (items: any[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items }) }] } }] });

describe('visual dish descriptions for image prompts', () => {
  const service = new DishVisualsService();
  beforeEach(() => (callGemini as jest.Mock).mockReset());

  it('returns one English description per dish in a single request', async () => {
    (callGemini as jest.Mock).mockResolvedValue(
      reply([
        { id: 'a', visual: 'Flaky layered South Indian flatbread torn open on a banana leaf with salna gravy' },
        { id: 'b', visual: 'Frothy South Indian filter coffee in a steel tumbler set in a davara' },
      ]),
    );
    const out = await service.describe([
      { key: 'a', name: 'புரோட்டா', englishName: 'Parotta' },
      { key: 'b', name: 'filter காபி', englishName: 'Filter Coffee' },
    ]);
    expect(callGemini).toHaveBeenCalledTimes(1);
    expect(out.get('b')).toMatch(/steel tumbler/);
    expect(out.size).toBe(2);
  });

  it('drops answers that are not plain English, too short or for unknown dishes', async () => {
    (callGemini as jest.Mock).mockResolvedValue(
      reply([
        { id: 'a', visual: 'சூடான பரோட்டா தட்டில் பரிமாறப்படுகிறது மற்றும் சால்னா' },
        { id: 'b', visual: 'too short' },
        { id: 'x', visual: 'A perfectly fine description of some dish that was never asked for' },
      ]),
    );
    const out = await service.describe([{ key: 'a', name: 'a' }, { key: 'b', name: 'b' }]);
    expect(out.size).toBe(0);
  });

  it('a failed request gives no descriptions, so name-based prompts are used', async () => {
    (callGemini as jest.Mock).mockRejectedValue(new Error('quota'));
    expect((await service.describe([{ key: 'a', name: 'Dosa' }])).size).toBe(0);
  });

  it('large requests are split into groups of 25', async () => {
    (callGemini as jest.Mock).mockResolvedValue(reply([]));
    await service.describe(Array.from({ length: 30 }, (_, i) => ({ key: String(i), name: `Dish ${i}` })));
    expect(callGemini).toHaveBeenCalledTimes(2);
  });
});
