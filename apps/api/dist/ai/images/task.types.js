"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTIVE_JOBS = exports.WAITING_FOR_PROVIDER = exports.ACTIVE_TASKS = void 0;
exports.englishOf = englishOf;
exports.buildDishPrompt = buildDishPrompt;
exports.ACTIVE_TASKS = [
    'PENDING',
    'QUEUED',
    'RETRYING',
    'PROCESSING',
    'SUBMITTED',
    'WAITING',
    'GENERATED',
];
exports.WAITING_FOR_PROVIDER = ['QUEUED', 'RETRYING'];
exports.ACTIVE_JOBS = ['PENDING', 'SUBMITTED'];
function englishOf(translations) {
    const en = translations?.en;
    return en && typeof en === 'object' ? { name: en.name || undefined, description: en.description || undefined } : {};
}
const PHOTO_STYLE = 'Professional food photography for a restaurant menu: one serving, centred, as it is traditionally served, ' +
    'soft natural light, shallow depth of field, realistic texture. No text, no lettering, no watermark, no people, no hands.';
function buildDishPrompt(name, category, description, english = {}, visual) {
    const latin = (text) => Boolean(text) && [...text].filter((c) => /\p{L}/u.test(c)).every((c) => /\p{Script=Latin}/u.test(c));
    if (visual)
        return `${visual.trim().replace(/\.?$/, '.')} ${PHOTO_STYLE}`.slice(0, 2000);
    const title = english.name?.trim() || name.trim();
    const section = english.category || (latin(category) ? category : undefined);
    const about = english.description || (latin(description) ? description : undefined);
    return [
        `"${title}"`,
        section ? `, a dish from the "${section}" section of a restaurant menu` : ', a dish from a restaurant menu',
        about ? `: ${about.trim().replace(/\.$/, '')}` : '',
        `. ${PHOTO_STYLE}`,
    ]
        .join('')
        .slice(0, 2000);
}
//# sourceMappingURL=task.types.js.map