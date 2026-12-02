import { Injectable, Logger } from '@nestjs/common';
import { callGemini } from '../gemini.client';

export interface DishForVisual {
  /** Anything unique per dish in the request */
  key: string;
  name: string;
  englishName?: string;
  category?: string;
  description?: string;
}

const MAX_DISHES_PER_CALL = 25;

/** Share of letters that are Latin; an image prompt must be plain English */
function latinShare(text: string): number {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  return letters.length ? letters.filter((c) => /\p{Script=Latin}/u.test(c)).length / letters.length : 0;
}

/**
 * Image models do not know most regional dishes by name ("Kothu Parotta", "Pongal"), so one Gemini
 * text request turns each dish into a short English description of what it looks like when served.
 * That description becomes the image prompt. Any failure returns no description for that dish and
 * the caller falls back to the plain name-based prompt.
 */
@Injectable()
export class DishVisualsService {
  private readonly logger = new Logger(DishVisualsService.name);

  async describe(dishes: DishForVisual[], timeoutMs = 15000): Promise<Map<string, string>> {
    const visuals = new Map<string, string>();
    for (let i = 0; i < dishes.length; i += MAX_DISHES_PER_CALL) {
      const batch = dishes.slice(i, i + MAX_DISHES_PER_CALL);
      try {
        const list = batch.map((d) => ({
          id: d.key,
          name: d.englishName || d.name,
          originalName: d.englishName && d.englishName !== d.name ? d.name : undefined,
          section: d.category || undefined,
          menuDescription: d.description || undefined,
        }));
        const data = await callGemini(
          {
            contents: [
              {
                parts: [
                  {
                    text: `You write prompts for an AI image generator that does not know regional dish names.
For each menu item below, write ONE English sentence (25 to 60 words) describing exactly what the finished item looks like when served in a restaurant:
- its main components and how they are cut or shaped, colours and textures, sauce or gravy, garnish
- what it is usually served with (for example chutney, sambar, raita) and the vessel (plate, bowl, banana leaf, steel tumbler and davara, glass, cup)
- the cuisine, for example "South Indian" or "Chettinad"
Rules: plain English only, no words in other scripts; you may use the dish name once but the sentence must make sense without it; a drink is described in its glass or cup; do not mention the camera, background, lighting, text or people.
Return only JSON: {"items":[{"id":"<id>","visual":"<sentence>"}]} with one entry per item.
Items: ${JSON.stringify(list)}`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.3, responseMimeType: 'application/json', maxOutputTokens: 4096 },
          },
          timeoutMs,
        );
        const text = (data?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
        const items: any[] = JSON.parse(text)?.items || [];
        const keys = new Set(batch.map((d) => d.key));
        for (const item of items) {
          const key = String(item?.id || '');
          const visual = String(item?.visual || '').replace(/\s+/g, ' ').trim();
          // Only clean, plain-English sentences of a sensible length are used
          if (keys.has(key) && visual.length >= 20 && visual.length <= 700 && latinShare(visual) > 0.95) {
            visuals.set(key, visual);
          }
        }
      } catch (err: any) {
        this.logger.warn(`Could not describe dishes for AI photos; using name-based prompts: ${err.message}`);
      }
    }
    return visuals;
  }
}
