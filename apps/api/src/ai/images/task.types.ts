/** Task states that can still change. Followers wait in PENDING for their leader. */
export const ACTIVE_TASKS = [
  'PENDING',
  'QUEUED',
  'RETRYING',
  'PROCESSING',
  'SUBMITTED',
  'WAITING',
  'GENERATED',
];
export const WAITING_FOR_PROVIDER = ['QUEUED', 'RETRYING'];
export const ACTIVE_JOBS = ['PENDING', 'SUBMITTED'];

/** English text saved with a dish or category imported in another language */
export function englishOf(translations: unknown): { name?: string; description?: string } {
  const en = (translations as any)?.en;
  return en && typeof en === 'object' ? { name: en.name || undefined, description: en.description || undefined } : {};
}

const PHOTO_STYLE =
  'Professional food photography for a restaurant menu: one serving, centred, as it is traditionally served, ' +
  'soft natural light, shallow depth of field, realistic texture. No text, no lettering, no watermark, no people, no hands.';

/**
 * The prompt sent to the image provider. Image models understand plain English and do not know most
 * regional dishes, so a visual description (written by Gemini when the photo is requested) leads.
 * Without one, the English name and description are used. Local-script text is never sent: models
 * may draw it as letters.
 */
export function buildDishPrompt(
  name: string,
  category?: string,
  description?: string,
  english: { name?: string; category?: string; description?: string } = {},
  visual?: string,
): string {
  const latin = (text?: string) =>
    Boolean(text) && [...text!].filter((c) => /\p{L}/u.test(c)).every((c) => /\p{Script=Latin}/u.test(c));
  if (visual) return `${visual.trim().replace(/\.?$/, '.')} ${PHOTO_STYLE}`.slice(0, 2000);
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
