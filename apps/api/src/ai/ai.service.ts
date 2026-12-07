import { permissionsForRole } from '../staff/role-presets';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { MenuCategoryDto, MenuItemDto, QuickSetupDto } from './dto/ai.dto';
import { callGemini, getGeminiKey } from './gemini.client';
import { ImageSearchService } from './images/image-search.service';
import { AiImageJobService, QueueResult } from './images/ai-image-job.service';
import 'multer';
import * as bcrypt from 'bcrypt';
import { hashPin } from '../staff/pin.util';
import { randomBytes } from 'crypto';
import { isStockPhotoUrl } from '../common/storage/dish-image.util';

/** A price written in any form ("₹ 40", "40/-", "௪௦", "30 / 50") becomes a number; the first one wins */
export function parsePrice(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
  const text = String(value ?? '')
    .replace(/[\u0BE6-\u0BEF]/g, (d) => String(d.charCodeAt(0) - 0x0be6))
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/(\d),(?=\d{3}\b)/g, '$1');
  const match = text.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly imageSearch: ImageSearchService,
    private readonly imageJobs: AiImageJobService,
  ) {}

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private async generateUniqueRestaurantSlug(name: string): Promise<string> {
    const baseSlug = this.slugify(name) || 'store';
    let slug = baseSlug;
    let counter = 1;
    while (await this.prisma.restaurant.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
    return slug;
  }

  private async generateUniqueBranchSlug(name: string): Promise<string> {
    const baseSlug = this.slugify(name) || 'branch';
    let slug = baseSlug;
    let counter = 1;
    while (await this.prisma.branch.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
    return slug;
  }

  /**
   * English text saved beside an imported name that is in another language.
   * Nothing is saved when the English matches the main text.
   */
  private englishTranslation(name: string, nameEn?: string, description?: string, descriptionEn?: string) {
    const en = (nameEn || '').trim();
    if (!en || en.toLowerCase() === (name || '').trim().toLowerCase()) return undefined;
    return { en: { name: en, description: (descriptionEn || '').trim() || (description || '').trim() } };
  }

  /**
   * Helper: Normalize parsed menu JSON into standard Category & Item structure
   */
  private normalizeMenuCategories(parsed: any): any[] {
    let list: any[] = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.categories)) {
        list = parsed.categories;
      } else if (Array.isArray(parsed.menu)) {
        list = parsed.menu;
      } else if (Array.isArray(parsed.items)) {
        list = [{ name: parsed.name || 'Menu', items: parsed.items }];
      } else {
        const keys = Object.keys(parsed);
        const arrayKey = keys.find((k) => Array.isArray(parsed[k]));
        if (arrayKey) {
          list = parsed[arrayKey];
        }
      }
    }

    return list
      .map((cat: any, idx: number) => {
        const catName =
          cat.name || cat.category || cat.title || cat.categoryName || `Category ${idx + 1}`;
        const rawItems = cat.items || cat.dishes || cat.products || [];
        const items = Array.isArray(rawItems)
          ? rawItems
              .map((item: any) => ({
                name: String(item.name || item.dish || item.title || '').trim(),
                price: parsePrice(item.price ?? item.cost ?? item.rate ?? item.amount),
                description: String(item.description || item.desc || '').trim(),
                imageUrl: String(item.imageUrl || item.image || '').trim(),
                searchName: String(item.searchName || '').trim(),
                nameEn: String(item.nameEn || '').trim(),
                descriptionEn: String(item.descriptionEn || '').trim(),
              }))
              .filter((item: any) => item.name.length > 0)
          : [];
        return {
          name: String(catName).trim(),
          nameEn: String(cat.nameEn || '').trim(),
          items,
        };
      })
      .filter((c: any) => c.items.length > 0);
  }

  /**
   * 1. Call Gemini to generate a mouth-watering 1-sentence food description
   */
  async generateDishDescription(dishName: string, categoryName = 'Food'): Promise<string> {
    const prompt = `You are a culinary copywriter. Write an appetizing, mouth-watering 1-sentence food description (strictly under 15 words) for "${dishName}" in the category "${categoryName}". Write it in the same language and script as the dish name (Tamil name: Tamil text, English name: English text). Return ONLY the 1-sentence description text, without quotes, introductory text, or markdown.`;

    try {
      const data = await callGemini({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 300,
        },
      });

      const parts = data?.candidates?.[0]?.content?.parts || [];
      const generated = parts.map((p: any) => p.text || '').join('\n').trim();
      if (!generated) throw new Error('Empty response');
      return generated;
    } catch (err: any) {
      this.logger.error(`Error in generateDishDescription: ${err.message}`);
      throw new ServiceUnavailableException('Could not generate a description right now. Please try again.');
    }
  }

  /**
   * 2. Verified stock photo candidates for one dish
   */
  async findDishImage(dishName: string, category?: string, refresh = false) {
    return this.imageSearch.findForDish({ name: dishName, category }, refresh);
  }

  async uploadDishImage(file?: Express.Multer.File) {
    if (!file || !/^image\/(jpeg|png|webp|avif)$/.test(file.mimetype)) {
      throw new BadRequestException('Please choose a JPG, PNG, WebP or AVIF image.');
    }
    return this.storageService.uploadFile(file, 'products');
  }

  /**
   * 3. Parse uploaded menu image/PDF/JSON using Gemini Vision OCR or Direct JSON
   */
  async parseMenuImage(fileBuffer: Buffer, mimeType: string) {
    // 1. Direct JSON check
    try {
      const textContent = fileBuffer.toString('utf-8').trim();
      if (
        mimeType?.includes('json') ||
        (textContent.startsWith('{') && textContent.endsWith('}')) ||
        (textContent.startsWith('[') && textContent.endsWith(']'))
      ) {
        const parsed = JSON.parse(textContent);
        let extractedCats: any[] = [];
        if (Array.isArray(parsed)) {
          if (parsed.length > 0) {
            if (parsed[0].items) {
              extractedCats = parsed;
            } else {
              extractedCats = [{ name: 'Menu', items: parsed }];
            }
          }
        } else if (parsed.categories && Array.isArray(parsed.categories)) {
          extractedCats = parsed.categories;
        } else if (parsed.items && Array.isArray(parsed.items)) {
          extractedCats = [{ name: parsed.name || 'Menu', items: parsed.items }];
        }

        if (extractedCats.length > 0) {
          const enrichedCategories = await this.enrichMenu(extractedCats);
          return {
            success: true,
            categories: enrichedCategories,
          };
        }
      }
    } catch (e) {
      // Continue to OCR / Gemini parsing
    }

    const apiKey = getGeminiKey();
    const isTextOrCsv =
      mimeType?.includes('csv') ||
      mimeType?.includes('text') ||
      mimeType?.includes('plain');

    const prompt = `You are an expert restaurant menu digitizer.
Analyze this menu image or document. Extract all categories and individual dish items with their prices.
Rules:
1. Extract Category names (e.g. Starters, Main Course, Beverages, Desserts).
2. For each item extract:
   - "name": The dish title EXACTLY as printed, in the menu's own language and script. Never translate it. Only tidy capitalisation for Latin scripts.
   - "nameEn": The dish title in English (a translation or transliteration). Same as "name" when the menu is already English.
   - "price": The price printed for this dish, as a plain number (e.g. 150 or 8.50). Look beside the dish, at the end of its line and in price columns. Ignore symbols such as ₹, Rs, /- and convert Tamil, Hindi or other local digits to normal digits (௪௦ = 40). When there are several prices (half/full, small/large), use the lowest. If one price is printed for a whole section, use it for each dish in it. Use 0 only when no price is printed at all.
   - "description": If printed on the menu, extract it in its original language. If NOT printed, write an appetizing 1-sentence food description (strictly under 15 words) in the SAME language and script as "name". It must never be English unless the menu itself is in English.
   - "descriptionEn": The same description in English. Same as "description" when the menu is already English.
   - "searchName": A short English phrase for finding a photo of the COOKED dish: the English dish name plus its cuisine or dish type, for example "South Indian onion uttapam pancake", "Indian gobi fried rice", "idli with sambar". Translate or transliterate local scripts, drop quantities, and never leave only an ingredient (an onion dish must not search for just "onion").
3. Return ONLY valid JSON in this exact structure ("sourceLanguage" is the English name of the menu's language, for example "Tamil"):
{
  "sourceLanguage": "Tamil",
  "categories": [
    {
      "name": "Category name in the menu's own language",
      "nameEn": "Category name in English",
      "items": [
        {
          "name": "Dish name in the menu's own language",
          "nameEn": "Dish name in English",
          "price": 12.50,
          "description": "",
          "descriptionEn": "",
          "searchName": "Dish name in English"
        }
      ]
    }
  ]
}
Do NOT include markdown backticks (\`\`\`json), comments, or introductory text. Return only valid JSON.`;

    try {
      const parts: any[] = [];
      if (isTextOrCsv) {
        const textContent = fileBuffer.toString('utf-8');
        parts.push({ text: `${prompt}\n\nDocument contents:\n${textContent}` });
      } else {
        const base64Data = fileBuffer.toString('base64');
        let uploadMime = mimeType || 'image/jpeg';
        if (uploadMime.includes('avif') || !uploadMime.startsWith('image/')) {
          uploadMime = 'image/jpeg'; // Send compatible mime for Gemini Vision
        }
        parts.push({ text: prompt });
        parts.push({
          inlineData: {
            mimeType: uploadMime,
            data: base64Data,
          },
        });
      }

      const data = await callGemini({
        contents: [
          {
            parts,
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 8192,
        },
      });

      const responseParts = data?.candidates?.[0]?.content?.parts || [];
      let rawText = responseParts.map((p: any) => p.text || '').join('\n').trim();

      // Robust JSON parsing with multi-stage fallback
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (_) {
        // Fallback 1: Extract from markdown code fences
        const codeBlock = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        if (codeBlock) {
          try {
            parsed = JSON.parse(codeBlock[1]);
          } catch (__) {}
        }

        // Fallback 2: Extract substring between outermost { }
        if (!parsed) {
          const firstBrace = rawText.indexOf('{');
          const lastBrace = rawText.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace > firstBrace) {
            try {
              parsed = JSON.parse(rawText.slice(firstBrace, lastBrace + 1));
            } catch (__) {}
          }
        }

        // Fallback 3: Extract substring between outermost [ ]
        if (!parsed) {
          const firstBracket = rawText.indexOf('[');
          const lastBracket = rawText.lastIndexOf(']');
          if (firstBracket !== -1 && lastBracket > firstBracket) {
            try {
              parsed = JSON.parse(rawText.slice(firstBracket, lastBracket + 1));
            } catch (__) {}
          }
        }
      }

      if (!parsed) {
        this.logger.error(`Failed to parse Gemini output JSON: ${rawText}`);
        throw new BadRequestException('AI could not format the menu clearly. Please verify the image quality.');
      }

      const normalizedCats = this.normalizeMenuCategories(parsed);
      if (normalizedCats.length === 0) {
        throw new BadRequestException(
          'Could not detect any menu items in the image. Please upload a clear photo showing dish names and prices.',
        );
      }

      // Descriptions stay in the menu's own language
      await this.keepDescriptionsInMenuLanguage(normalizedCats, parsed?.sourceLanguage);

      // Enrich items with descriptions and images
      const enrichedCategories = await this.enrichMenu(normalizedCats);
      return {
        success: true,
        categories: enrichedCategories,
      };
    } catch (err: any) {
      this.logger.error(`Error in parseMenuImage: ${err.message}`);
      throw err;
    }
  }

  /**
   * Bulk Import parsed menu items into an existing restaurant concept
   */
  async bulkImportMenu(userId: string, restaurantId: string, categories: MenuCategoryDto[]) {
    // Adds shared dishes: Digital Menu page + every outlet (same rule as adding a dish)
    await this.imageJobs.assertMenuAccess(userId, restaurantId);
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: { branches: true },
    });

    if (!restaurant) {
      throw new BadRequestException('Restaurant concept not found');
    }

    await this.persistImages(categories);

    const generate: string[] = [];
    const summary = await this.prisma.$transaction(
      async (tx) => {
        let categoriesCreated = 0;
        let productsCreated = 0;
        let duplicatesSkipped = 0;

        for (let i = 0; i < categories.length; i++) {
          const catDto = categories[i];
          let category = await tx.category.findFirst({
            where: { restaurantId, name: catDto.name, isDeleted: false },
          });

          if (!category) {
            category = await tx.category.create({
              data: {
                restaurantId,
                name: catDto.name,
                sortOrder: i,
                translations: this.englishTranslation(catDto.name, catDto.nameEn) as any,
              },
            });
            categoriesCreated++;
          }

          const existing = await tx.product.findMany({
            where: { categoryId: category.id, isDeleted: false },
            select: { name: true },
          });
          const names = new Set(existing.map((p) => p.name.trim().toLowerCase()));

          for (const item of catDto.items || []) {
            if (!item.allowDuplicate && names.has(item.name.trim().toLowerCase())) {
              duplicatesSkipped++;
              continue;
            }
            const product = await tx.product.create({
              data: {
                restaurantId,
                categoryId: category.id,
                name: item.name,
                description: item.description || '',
                basePrice: item.price || 0,
                imageUrl: item.imageUrl || null,
                imageCredit: item.imageCredit ? { ...item.imageCredit } : undefined,
                translations: this.englishTranslation(item.name, item.nameEn, item.description, item.descriptionEn) as any,
              },
            });
            productsCreated++;
            names.add(item.name.trim().toLowerCase());
            if (item.generateImage) generate.push(product.id);

            // Link to all branches of this restaurant
            for (const branch of restaurant.branches) {
              await tx.branchProduct.upsert({
                where: {
                  branchId_productId: {
                    branchId: branch.id,
                    productId: product.id,
                  },
                },
                create: {
                  branchId: branch.id,
                  productId: product.id,
                  isAvailable: true,
                },
                update: { isAvailable: true },
              });
            }
          }
        }

        return { categoriesCreated, productsCreated, duplicatesSkipped };
      },
      { maxWait: 10000, timeout: 60000 }, // large menus
    );

    const aiImages = await this.queueImages(userId, restaurantId, generate);
    const skippedNote = summary.duplicatesSkipped
      ? ` ${summary.duplicatesSkipped} already in the menu were skipped.`
      : '';

    return {
      success: true,
      message: `Imported ${summary.productsCreated} dishes across ${summary.categoriesCreated} new categories.${skippedNote}`,
      ...summary,
      aiImages,
    };
  }

  /** Saves pasted image URLs locally and reports stock photo use (best-effort, outside transactions) */
  private async persistImages(categories: MenuCategoryDto[]) {
    for (const catDto of categories) {
      await Promise.all(
        (catDto.items || []).map(async (item: MenuItemDto) => {
          // The credit belongs to the stock photo only
          if (item.imageCredit && !isStockPhotoUrl(item.imageUrl || '')) item.imageCredit = undefined;
          if (item.imageCredit) void this.imageSearch.trackDownload(item.imageCredit);
          if (item.imageUrl?.startsWith('http')) {
            item.imageUrl = await this.storageService.persistDishImageUrl(item.imageUrl);
          }
        }),
      );
    }
  }

  /** Queueing never fails the surrounding import or setup */
  private async queueImages(
    userId: string,
    restaurantId: string,
    productIds: string[],
  ): Promise<QueueResult | null> {
    if (productIds.length === 0) return null;
    try {
      return await this.imageJobs.queue(userId, restaurantId, productIds);
    } catch (err: any) {
      this.logger.error(`Could not queue AI photos: ${err.message}`);
      return {
        jobId: null,
        queued: 0,
        skipped: [],
        message: 'Dishes were saved, but AI photos could not be queued. Use "Generate AI photos" on the Menu page.',
      };
    }
  }

  /**
   * Helper: Enrich extracted menu with auto-descriptions and verified food photos
   */
  /**
   * Descriptions must be in the menu's own language. When the AI wrote an English one for a dish named
   * in another script, the English text is translated back in one extra request. If that fails the
   * English text is kept rather than losing the description.
   */
  async keepDescriptionsInMenuLanguage(categories: any[], language?: string): Promise<void> {
    const letters = (text: string) => [...text].filter((c) => /\p{L}/u.test(c));
    const latinShare = (text: string) => {
      const all = letters(text);
      return all.length ? all.filter((c) => /\p{Script=Latin}/u.test(c)).length / all.length : 0;
    };
    const wrong = categories
      .flatMap((c) => c.items)
      .filter(
        (item: any) =>
          letters(item.name).length > 0 &&
          latinShare(item.name) < 0.5 &&
          (item.description || item.descriptionEn) &&
          latinShare(item.description || '') > 0.6,
      );
    if (wrong.length === 0) return;

    const target = language && language.trim() ? language.trim() : 'the same language as the dish names';
    for (let i = 0; i < wrong.length; i += 40) {
      const batch = wrong.slice(i, i + 40);
      try {
        const data = await callGemini({
          contents: [
            {
              parts: [
                {
                  text: `Translate each food description into ${target}, using its native script. Keep it short, appetizing and natural. Return ONLY a JSON array of strings in the same order, with exactly ${batch.length} entries.\n${JSON.stringify(batch.map((item: any) => item.description || item.descriptionEn))}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json', maxOutputTokens: 4096 },
        });
        const text = (data?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
        const translated = JSON.parse(text);
        if (Array.isArray(translated) && translated.length === batch.length) {
          batch.forEach((item: any, index: number) => {
            const value = String(translated[index] || '').trim();
            if (value) {
              item.descriptionEn = item.descriptionEn || item.description;
              item.description = value;
            }
          });
        }
      } catch (err: any) {
        this.logger.warn(`Could not translate descriptions back to the menu language: ${err.message}`);
      }
    }
  }

  async enrichMenu(categories: any[]) {
    const flat = categories.flatMap((cat) =>
      (cat.items || []).map((item: any) => ({ item, category: cat.name })),
    );
    const missing = flat.filter(({ item }) => !item.imageUrl);
    const found = await this.imageSearch.findForDishes(
      missing.map(({ item, category }) => ({
        name: String(item.name),
        searchName: item.searchName,
        category,
      })),
    );
    const images = new Map(missing.map((m, i) => [m.item, found[i]]));

    return categories.map((cat) => ({
      name: cat.name,
      nameEn: cat.nameEn || '',
      items: (cat.items || []).map((item: any) => ({
        name: item.name,
        nameEn: item.nameEn || '',
        descriptionEn: item.descriptionEn || '',
        price: Number(item.price) || 0,
        description:
          item.description?.trim() ||
          item.descriptionEn?.trim() ||
          `Delicious freshly prepared ${item.name} made with authentic ingredients.`,
        ...(images.get(item) || {
          imageUrl: item.imageUrl,
          imageStatus: 'provided',
          imageCandidates: [],
        }),
      })),
    }));
  }

  /**
   * 4. Atomic 5-Minute Quick Setup Execution
   * Creates Restaurant, 100 free credits, Branch, Categories, Products, and Staff in one atomic call.
   */
  async executeQuickSetup(ownerId: string, dto: QuickSetupDto) {
    try {
      const owner = await this.prisma.user.findUnique({
        where: { id: ownerId },
        select: { id: true },
      });
      if (!owner) {
        throw new BadRequestException('Owner account not found. Please log out and sign in again.');
      }

      const restaurantSlug = await this.generateUniqueRestaurantSlug(dto.restaurantName);
    const branchSlug = await this.generateUniqueBranchSlug(`${dto.restaurantName} main`);
    const currency = dto.currency || 'INR';

    if (dto.categories) await this.persistImages(dto.categories);

    // Pre-hash staff password outside transaction to avoid wasting transaction time
    let staffEmail: string | null = null;
    let staffPasswordHash: string | null = null;
    if (dto.staffName && (dto.staffPin || dto.staffEmail)) {
      staffEmail = dto.staffEmail?.trim().toLowerCase() || null;
      // A login email needs a real password; without one the account gets an unguessable password
      // and the staff member signs in with their PIN
      const typed = dto.staffPassword?.trim() || '';
      if (staffEmail && typed.length < 8) {
        throw new BadRequestException('Set a password of at least 8 characters for the staff login');
      }
      staffPasswordHash = await bcrypt.hash(typed || randomBytes(24).toString('hex'), 10);
    }

    const generate: string[] = [];
    const result = await this.prisma.$transaction(
      async (tx) => {
      generate.length = 0;
      // 1. Create Restaurant with initial 100 free credits
      const restaurant = await tx.restaurant.create({
        data: {
          ownerId,
          name: dto.restaurantName,
          slug: restaurantSlug,
          defaultCurrency: currency,
          creditBalance: 100,
          paymentConfig: {
            enableCash: true,
            serviceType: dto.serviceType || 'DINE_IN',
          },
        },
      });

      // 2. Provision Initial 100 Free Credits in Ledger
      await tx.creditLedger.create({
        data: {
          restaurantId: restaurant.id,
          delta: 100,
          reason: 'SIGNUP_BONUS',
          balanceAfter: 100,
        },
      });

      // 3. Create Default Branch (Storefront)
      const branch = await tx.branch.create({
        data: {
          restaurantId: restaurant.id,
          name: `${dto.restaurantName} - Main Store`,
          slug: branchSlug,
          currency,
          address: dto.address?.trim() || null,
          latitude: dto.latitude,
          longitude: dto.longitude,
          orderRadiusMeters: dto.orderRadiusMeters,
          geofenceEnabled: dto.geofenceEnabled,
          isActive: true,
        },
      });

      // 4. Create Menu Categories & Products if provided
      let categoriesCreated = 0;
      let productsCreated = 0;

      if (dto.categories && dto.categories.length > 0) {
        for (let i = 0; i < dto.categories.length; i++) {
          const catDto = dto.categories[i];
          const category = await tx.category.create({
            data: {
              restaurantId: restaurant.id,
              name: catDto.name,
              sortOrder: i,
              translations: this.englishTranslation(catDto.name, catDto.nameEn) as any,
            },
          });
          categoriesCreated++;

          for (const itemDto of catDto.items || []) {
            const product = await tx.product.create({
              data: {
                restaurantId: restaurant.id,
                categoryId: category.id,
                name: (itemDto.name || 'Dish').trim(),
                description: itemDto.description || '',
                basePrice: Number(itemDto.price) || 0,
                imageUrl: itemDto.imageUrl || null,
                imageCredit: itemDto.imageCredit ? { ...itemDto.imageCredit } : undefined,
                translations: this.englishTranslation(itemDto.name, itemDto.nameEn, itemDto.description, itemDto.descriptionEn) as any,
              },
            });
            productsCreated++;
            if (itemDto.generateImage) generate.push(product.id);

            // Link to Branch
            await tx.branchProduct.create({
              data: {
                branchId: branch.id,
                productId: product.id,
                isAvailable: true,
              },
            });
          }
        }
      }

      // 5. Create Staff Member with 4-Digit PIN and optional Email/Password if provided
      let staffCreated = null;
      if (dto.staffName && (dto.staffPin || dto.staffEmail)) {
        // Use provided email or generate unique internal email
        const resolvedStaffEmail =
          staffEmail ||
          `staff_${restaurant.id.slice(0, 8)}_${Date.now()}@instantqr.internal`;

        const existingStaffUser = await tx.user.findUnique({
          where: { email: resolvedStaffEmail },
        });
        if (existingStaffUser) {
          throw new BadRequestException(
            `Staff email "${resolvedStaffEmail}" is already registered to another account. Please use a different email.`,
          );
        }

        const staffUser = await tx.user.create({
          data: {
            email: resolvedStaffEmail,
            name: dto.staffName,
            passwordHash: staffPasswordHash!,
            role: 'STAFF',
          },
        });

        staffCreated = await tx.staffMember.create({
          data: {
            restaurantId: restaurant.id,
            userId: staffUser.id,
            role: dto.staffRole || 'CASHIER',
            pinCode: dto.staffPin ? await hashPin(dto.staffPin) : null,
            assignedBranches: ['ALL'],
            permissions: permissionsForRole(dto.staffRole || 'CASHIER'),
          },
        });
      }

      return {
        success: true,
        message: '5-Minute Quick Setup Completed Successfully!',
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          slug: restaurant.slug,
          currency: restaurant.defaultCurrency,
          creditBalance: restaurant.creditBalance,
        },
        branch: {
          id: branch.id,
          name: branch.name,
          slug: branch.slug,
          storefrontPath: `/r/${branch.slug}`,
        },
        counts: {
          categoriesCount: categoriesCreated,
          productsCount: productsCreated,
          freeCredits: 100,
        },
        staff: staffCreated
          ? {
              name: dto.staffName,
              email: dto.staffEmail || undefined,
              role: staffCreated.role,
              // Shown once, as typed; only a hash is stored
              pinCode: dto.staffPin || null,
            }
          : null,
      };
    },
    { maxWait: 10000, timeout: 60000 },
    );

    const aiImages = await this.queueImages(ownerId, result.restaurant.id, generate);
    return { ...result, aiImages };
    } catch (err: any) {
      this.logger.error(`Quick Setup failed for owner=${ownerId}: ${err?.message}`, err?.stack);
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new InternalServerErrorException(
        err?.message || 'Failed to complete Quick Setup. Please check API logs.',
      );
    }
  }

  // ==========================================
  // Multilingual Menu Translation Engine (Gemini Flash)
  // ==========================================
  private readonly DEFAULT_LANGUAGES = [
    { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
    { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', flag: '🇮🇳' },
    { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', flag: '🇮🇳' },
    { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', flag: '🇮🇳' },
    { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', flag: '🇮🇳' },
    { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
    { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
    { code: 'ar', name: 'Arabic', nativeName: 'العربية', flag: '🇦🇪' },
    { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', flag: '🇲🇾' },
  ];

  async getSupportedLanguages() {
    try {
      const custom = await this.prisma.customLanguage.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      });

      const defaultCodes = new Set(this.DEFAULT_LANGUAGES.map((l) => l.code));
      const customFiltered = custom.filter((c) => !defaultCodes.has(c.code));

      return [
        ...this.DEFAULT_LANGUAGES,
        ...customFiltered.map((c) => ({
          code: c.code,
          name: c.name,
          nativeName: c.nativeName,
          flag: c.flag || '🌐',
          direction: c.direction || 'ltr',
          isCustom: true,
        })),
      ];
    } catch {
      return this.DEFAULT_LANGUAGES;
    }
  }

  async addCustomLanguage(dto: { code: string; name: string; nativeName: string; flag?: string; direction?: string }) {
    const cleanCode = dto.code.trim().toLowerCase();
    if (!cleanCode || cleanCode.length < 2) {
      throw new BadRequestException('Valid language code (e.g. "de", "bn", "mr", "gu") is required.');
    }
    if (!dto.name?.trim() || !dto.nativeName?.trim()) {
      throw new BadRequestException('Language name and native name are required.');
    }

    return this.prisma.customLanguage.upsert({
      where: { code: cleanCode },
      create: {
        code: cleanCode,
        name: dto.name.trim(),
        nativeName: dto.nativeName.trim(),
        flag: dto.flag?.trim() || '🌐',
        direction: dto.direction?.trim() || 'ltr',
        isActive: true,
      },
      update: {
        name: dto.name.trim(),
        nativeName: dto.nativeName.trim(),
        flag: dto.flag?.trim() || '🌐',
        direction: dto.direction?.trim() || 'ltr',
        isActive: true,
      },
    });
  }

  async deleteCustomLanguage(code: string) {
    const cleanCode = code.trim().toLowerCase();
    return this.prisma.customLanguage.deleteMany({
      where: { code: cleanCode },
    });
  }

  async translateMenu(restaurantId: string, targetLanguages: string[]) {
    const apiKey = getGeminiKey();

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        categories: {
          where: { isDeleted: false },
          orderBy: { sortOrder: 'asc' },
        },
        products: {
          where: { isDeleted: false },
        },
      },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    if (restaurant.categories.length === 0 && restaurant.products.length === 0) {
      return { success: true, message: 'Menu is empty, nothing to translate.', totalUpdated: 0 };
    }

    const supported = await this.getSupportedLanguages();
    const validLanguages = supported.filter((l) => targetLanguages.includes(l.code));

    if (validLanguages.length === 0) {
      throw new BadRequestException('No valid target languages selected.');
    }

    const payloadCategories = restaurant.categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
    }));

    const payloadProducts = restaurant.products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description || '',
    }));

    // Initialize in-memory translation maps from current DB state to preserve existing translations
    const categoryTransMap: Record<string, Record<string, any>> = {};
    for (const cat of restaurant.categories) {
      categoryTransMap[cat.id] = { ...((cat.translations as Record<string, any>) || {}) };
    }

    const productTransMap: Record<string, Record<string, any>> = {};
    for (const prod of restaurant.products) {
      productTransMap[prod.id] = { ...((prod.translations as Record<string, any>) || {}) };
    }

    // Run translations in batches of 2 languages to avoid API rate limits and timeouts
    const results: PromiseSettledResult<{ langCode: string; parsed: any }>[] = [];
    for (let i = 0; i < validLanguages.length; i += 2) {
      const chunk = validLanguages.slice(i, i + 2);
      const chunkResults = await Promise.allSettled(
        chunk.map(async (lang) => {
          const prompt = `You are a culinary translator and menu copywriting expert. Translate the provided restaurant menu category names, dish names, and dish descriptions accurately and appetizingly into ${lang.name} (${lang.nativeName}, ISO code: "${lang.code}").
Ensure dish names that are typically transliterated (e.g. Biryani, Paneer, Tikka, Shawarma, Chai, Dosa) are phonetically transliterated into ${lang.nativeName} instead of meaningless literal translations. Descriptions should be rich, appetizing, and natural.

Categories to translate:
${JSON.stringify(payloadCategories)}

Dishes to translate:
${JSON.stringify(payloadProducts)}

Return strictly a JSON object with:
{
  "categories": [
    { "id": "category_id_string", "name": "translated_name", "description": "translated_description" }
  ],
  "products": [
    { "id": "product_id_string", "name": "translated_name", "description": "translated_description" }
  ]
}`;

          const data = await callGemini({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              responseMimeType: 'application/json',
              maxOutputTokens: 8192,
            },
          });

          const respParts = data?.candidates?.[0]?.content?.parts || [];
          const rawText = respParts.map((p: any) => p.text || '').join('\n').trim() || '{}';
          const parsed = JSON.parse(rawText);
          return { langCode: lang.code, parsed };
        }),
      );
      results.push(...chunkResults);
    }

    let totalUpdated = 0;
    const successfullyTranslatedLangs: string[] = [];

    for (const res of results) {
      if (res.status === 'fulfilled') {
        const { langCode, parsed } = res.value;
        successfullyTranslatedLangs.push(langCode);

        if (Array.isArray(parsed.categories)) {
          for (const c of parsed.categories) {
            if (categoryTransMap[c.id]) {
              const orig = restaurant.categories.find((x) => x.id === c.id);
              categoryTransMap[c.id][langCode] = {
                name: c.name?.trim() || orig?.name || '',
                description: c.description?.trim() || '',
              };
              totalUpdated++;
            }
          }
        }

        if (Array.isArray(parsed.products)) {
          for (const p of parsed.products) {
            if (productTransMap[p.id]) {
              const orig = restaurant.products.find((x) => x.id === p.id);
              productTransMap[p.id][langCode] = {
                name: p.name?.trim() || orig?.name || '',
                description: p.description?.trim() || '',
              };
              totalUpdated++;
            }
          }
        }
      } else {
        this.logger.error(`Translation failed for a language: ${res.reason}`);
      }
    }

    // Persist all accumulated translations to DB in parallel
    await Promise.all([
      ...Object.entries(categoryTransMap).map(([id, translations]) =>
        this.prisma.category.update({
          where: { id },
          data: { translations },
        }),
      ),
      ...Object.entries(productTransMap).map(([id, translations]) =>
        this.prisma.product.update({
          where: { id },
          data: { translations },
        }),
      ),
    ]);

    return {
      success: true,
      languages: validLanguages.map((l) => l.code),
      totalUpdated,
      message: `Menu successfully translated into ${validLanguages.map((l) => l.name).join(', ')}!`,
    };
  }

  // Manual update for product translation override
  /** Translations may only be changed by someone who can edit that restaurant's menu */
  async assertTranslationAccess(
    userId: string,
    target: { restaurantId?: string; productId?: string; categoryId?: string },
  ) {
    let restaurantId = target.restaurantId;
    if (target.productId) {
      restaurantId = (
        await this.prisma.product.findUnique({ where: { id: target.productId }, select: { restaurantId: true } })
      )?.restaurantId;
    } else if (target.categoryId) {
      restaurantId = (
        await this.prisma.category.findUnique({ where: { id: target.categoryId }, select: { restaurantId: true } })
      )?.restaurantId;
    }
    if (!restaurantId) throw new NotFoundException('Menu item not found');
    await this.imageJobs.assertMenuAccess(userId, restaurantId);
  }

  async updateProductTranslation(
    productId: string,
    langCode: string,
    name: string,
    description?: string,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('Product not found');

    const existing = (product.translations as Record<string, any>) || {};
    const updated = {
      ...existing,
      [langCode]: {
        name: name.trim(),
        description: description?.trim() || '',
      },
    };

    return this.prisma.product.update({
      where: { id: productId },
      data: { translations: updated },
    });
  }

  // Manual update for category translation override
  async updateCategoryTranslation(
    categoryId: string,
    langCode: string,
    name: string,
    description?: string,
  ) {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!category) throw new NotFoundException('Category not found');

    const existing = (category.translations as Record<string, any>) || {};
    const updated = {
      ...existing,
      [langCode]: {
        name: name.trim(),
        description: description?.trim() || '',
      },
    };

    return this.prisma.category.update({
      where: { id: categoryId },
      data: { translations: updated },
    });
  }
}
