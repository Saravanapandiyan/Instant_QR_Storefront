"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var DishVisualsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DishVisualsService = void 0;
const common_1 = require("@nestjs/common");
const gemini_client_1 = require("../gemini.client");
const MAX_DISHES_PER_CALL = 25;
function latinShare(text) {
    const letters = [...text].filter((c) => /\p{L}/u.test(c));
    return letters.length ? letters.filter((c) => /\p{Script=Latin}/u.test(c)).length / letters.length : 0;
}
let DishVisualsService = DishVisualsService_1 = class DishVisualsService {
    logger = new common_1.Logger(DishVisualsService_1.name);
    async describe(dishes, timeoutMs = 15000) {
        const visuals = new Map();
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
                const data = await (0, gemini_client_1.callGemini)({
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
                }, timeoutMs);
                const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
                const items = JSON.parse(text)?.items || [];
                const keys = new Set(batch.map((d) => d.key));
                for (const item of items) {
                    const key = String(item?.id || '');
                    const visual = String(item?.visual || '').replace(/\s+/g, ' ').trim();
                    if (keys.has(key) && visual.length >= 20 && visual.length <= 700 && latinShare(visual) > 0.95) {
                        visuals.set(key, visual);
                    }
                }
            }
            catch (err) {
                this.logger.warn(`Could not describe dishes for AI photos; using name-based prompts: ${err.message}`);
            }
        }
        return visuals;
    }
};
exports.DishVisualsService = DishVisualsService;
exports.DishVisualsService = DishVisualsService = DishVisualsService_1 = __decorate([
    (0, common_1.Injectable)()
], DishVisualsService);
//# sourceMappingURL=dish-visuals.service.js.map