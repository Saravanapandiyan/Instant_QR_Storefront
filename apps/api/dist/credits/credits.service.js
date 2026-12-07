"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var CreditsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CreditsService = void 0;
exports.packAmounts = packAmounts;
exports.sessionMatchesPack = sessionMatchesPack;
const common_1 = require("@nestjs/common");
const stripe_1 = __importDefault(require("stripe"));
const prisma_service_1 = require("../prisma/prisma.service");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const stripe_secrets_util_1 = require("../admin/stripe-secrets.util");
function packAmounts(pack) {
    const out = {};
    const inr = Math.round(Number(pack.priceInr || 0) * 100);
    const usd = Math.round(Number(pack.priceUsd || 0) * 100);
    if (Number.isFinite(inr) && inr > 0)
        out.inr = inr;
    if (Number.isFinite(usd) && usd > 0)
        out.usd = usd;
    return out;
}
function sessionMatchesPack(session, pack) {
    if (session.payment_status !== 'paid')
        return false;
    const currency = String(session.currency || '').toLowerCase();
    const expected = packAmounts(pack)[currency];
    return Boolean(expected) && session.amount_total === expected;
}
let CreditsService = CreditsService_1 = class CreditsService {
    prisma;
    access;
    logger = new common_1.Logger(CreditsService_1.name);
    constructor(prisma, access) {
        this.prisma = prisma;
        this.access = access;
    }
    async verifyRestaurantAccess(restaurantId, userId) {
        await this.access.assert(userId, restaurantId, 'member');
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: restaurantId },
            select: { id: true, name: true, creditBalance: true },
        });
        if (!restaurant)
            throw new common_1.NotFoundException('Restaurant not found');
        return restaurant;
    }
    async getBalance(restaurantId, userId) {
        const [restaurant, creditSetting] = await Promise.all([
            this.verifyRestaurantAccess(restaurantId, userId),
            this.prisma.platformSetting.findUnique({ where: { key: 'CREDIT_CONFIG' } }),
        ]);
        const enableGraceCredits = creditSetting?.value?.enableGraceCredits !== false;
        const balance = restaurant.creditBalance;
        const isGraceMode = enableGraceCredits && balance < 0;
        const graceOrdersUsed = isGraceMode ? Math.abs(balance) : 0;
        const graceOrdersRemaining = enableGraceCredits
            ? isGraceMode
                ? Math.max(0, 20 + balance)
                : 20
            : 0;
        const isExhausted = enableGraceCredits ? balance <= -20 : balance <= 0;
        const isLowCredit = balance < 20 && balance > 0;
        return {
            restaurantId: restaurant.id,
            restaurantName: restaurant.name,
            creditBalance: balance,
            enableGraceCredits,
            isGraceMode,
            graceOrdersUsed,
            graceOrdersRemaining,
            isExhausted,
            isLowCredit,
        };
    }
    async getLedger(restaurantId, userId, limit = 50, page = 1) {
        await this.verifyRestaurantAccess(restaurantId, userId);
        const take = Math.min(100, Math.max(1, limit));
        const skip = (Math.max(1, page) - 1) * take;
        const [entries, total] = await Promise.all([
            this.prisma.creditLedger.findMany({
                where: { restaurantId },
                orderBy: { createdAt: 'desc' },
                take,
                skip,
            }),
            this.prisma.creditLedger.count({
                where: { restaurantId },
            }),
        ]);
        return {
            entries,
            total,
            page,
            limit: take,
            totalPages: Math.ceil(total / take),
        };
    }
    async loadStripeConfig() {
        const setting = await this.prisma.platformSetting.findUnique({
            where: { key: 'STRIPE_CONFIG' },
        });
        const value = setting?.value;
        return value ? (0, stripe_secrets_util_1.openStripeSecrets)(value) : null;
    }
    async getStripeClient() {
        const config = await this.loadStripeConfig();
        if (!config || !config.isActive) {
            throw new common_1.BadRequestException('Online payments are turned off. Please contact support.');
        }
        const mode = config.mode === 'live' ? 'live' : 'test';
        const activeSecretKey = String((mode === 'live' ? config.liveSecretKey : config.testSecretKey) || '').trim();
        if (!activeSecretKey) {
            throw new common_1.BadRequestException('Online payments are not set up yet. Please contact support.');
        }
        try {
            const stripe = new stripe_1.default(activeSecretKey, {
                apiVersion: '2023-10-16',
            });
            return {
                stripe,
                config: {
                    mode,
                    defaultCurrency: config.defaultCurrency || 'INR',
                    isActive: Boolean(config.isActive),
                    webhookSecret: String((mode === 'live' ? config.liveWebhookSecret : config.testWebhookSecret) || '').trim(),
                },
            };
        }
        catch {
            throw new common_1.BadRequestException('Online payments are not available right now. Please try again later.');
        }
    }
    resolveReturnUrl(returnUrl, origin) {
        const base = (origin && /^https?:\/\//i.test(origin) ? origin : 'http://localhost:5173').replace(/\/+$/, '');
        if (returnUrl && origin) {
            try {
                const url = new URL(returnUrl);
                if (url.origin === origin.replace(/\/+$/, '')) {
                    url.search = '';
                    url.hash = '';
                    return url.toString();
                }
            }
            catch {
            }
        }
        return `${base}/owner/billing`;
    }
    async createStripeCheckoutSession(dto, userId, returnUrl) {
        const restaurant = await this.verifyRestaurantAccess(dto.restaurantId, userId);
        const pack = await this.prisma.pack.findUnique({
            where: { id: dto.packId },
        });
        if (!pack || !pack.isActive) {
            throw new common_1.BadRequestException('This credit pack is not available.');
        }
        const amounts = packAmounts(pack);
        const allowed = Object.keys(amounts);
        if (allowed.length === 0) {
            throw new common_1.BadRequestException('This credit pack cannot be bought online.');
        }
        const { stripe, config } = await this.getStripeClient();
        let targetCurrency;
        if (dto.currency) {
            targetCurrency = dto.currency.toLowerCase();
            if (!allowed.includes(targetCurrency)) {
                throw new common_1.BadRequestException('This pack cannot be paid in that currency.');
            }
        }
        else {
            const brandingSetting = await this.prisma.platformSetting.findUnique({
                where: { key: 'SITE_BRANDING' },
            });
            const preferred = String(brandingSetting?.value?.defaultCurrency || config.defaultCurrency || 'INR').toLowerCase();
            targetCurrency = allowed.includes(preferred) ? preferred : allowed[0];
        }
        const unitAmount = amounts[targetCurrency];
        const totalCredits = pack.ordersCount + (pack.bonusCredits || 0);
        const sep = returnUrl.includes('?') ? '&' : '?';
        try {
            const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
            const session = await stripe.checkout.sessions.create({
                line_items: [
                    {
                        price_data: {
                            currency: targetCurrency,
                            product_data: {
                                name: `${pack.name} (${totalCredits.toLocaleString()} Orders Credit Pack)`,
                                description: `Prepaid Order Credits Top-Up for ${restaurant.name} (${pack.ordersCount.toLocaleString()} orders + ${(pack.bonusCredits || 0).toLocaleString()} free bonus)`,
                            },
                            unit_amount: unitAmount,
                        },
                        quantity: 1,
                    },
                ],
                mode: 'payment',
                success_url: `${returnUrl}${sep}session_id={CHECKOUT_SESSION_ID}&success=true`,
                cancel_url: `${returnUrl}${sep}canceled=true`,
                client_reference_id: restaurant.id,
                customer_email: user?.email || undefined,
                metadata: {
                    restaurantId: restaurant.id,
                    restaurantName: restaurant.name,
                    packId: pack.id,
                    packName: pack.name,
                    ordersCount: String(pack.ordersCount),
                    bonusCredits: String(pack.bonusCredits || 0),
                    totalCredits: String(totalCredits),
                    priceCharged: String(unitAmount / 100),
                    currency: targetCurrency.toUpperCase(),
                    userId,
                },
            });
            if (!session.url) {
                throw new Error('No checkout URL');
            }
            return {
                checkoutUrl: session.url,
                sessionId: session.id,
            };
        }
        catch (err) {
            this.logger.warn(`Stripe checkout failed: ${err?.type || err?.name || 'error'} ${err?.code || ''}`.trim());
            throw new common_1.BadRequestException('Could not start the payment. Please try again.');
        }
    }
    async verifyAndFulfillStripeSession(sessionId, userId) {
        if (!sessionId || !sessionId.trim()) {
            throw new common_1.BadRequestException('Invalid session ID');
        }
        const { stripe } = await this.getStripeClient();
        let session;
        try {
            session = await stripe.checkout.sessions.retrieve(sessionId.trim());
        }
        catch {
            throw new common_1.BadRequestException('This payment could not be found.');
        }
        const restaurantId = session.metadata?.restaurantId || session.client_reference_id;
        if (!restaurantId) {
            throw new common_1.BadRequestException('This payment is not linked to a restaurant.');
        }
        await this.verifyRestaurantAccess(restaurantId, userId);
        return this.fulfilSession(session);
    }
    async handleStripeWebhook(rawBody, signature) {
        const { stripe, config } = await this.getStripeClient();
        if (!config.webhookSecret) {
            this.logger.warn('Stripe webhook received but no webhook signing secret is set');
            throw new common_1.BadRequestException('Webhook is not set up');
        }
        let event;
        try {
            event = stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret);
        }
        catch {
            throw new common_1.BadRequestException('Invalid signature');
        }
        if (Boolean(event.livemode) !== (config.mode === 'live')) {
            return { received: true, ignored: true };
        }
        if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
            const session = event.data.object;
            if (session.payment_status === 'paid') {
                try {
                    await this.fulfilSession(session);
                }
                catch (err) {
                    if (err instanceof common_1.BadRequestException || err instanceof common_1.NotFoundException) {
                        this.logger.warn(`Stripe session ${session.id} not fulfilled: ${err.message}`);
                        return { received: true, fulfilled: false };
                    }
                    throw err;
                }
            }
        }
        return { received: true };
    }
    async fulfilSession(session) {
        if (session.payment_status !== 'paid') {
            throw new common_1.BadRequestException('Payment has not been completed.');
        }
        const restaurantId = session.metadata?.restaurantId || session.client_reference_id;
        const packId = session.metadata?.packId;
        if (!restaurantId || !packId) {
            throw new common_1.BadRequestException('This payment is not linked to a credit pack.');
        }
        const [restaurant, pack] = await Promise.all([
            this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true } }),
            this.prisma.pack.findUnique({ where: { id: packId } }),
        ]);
        if (!restaurant)
            throw new common_1.NotFoundException('Restaurant not found');
        if (!pack)
            throw new common_1.BadRequestException('This payment is not linked to a credit pack.');
        if (!sessionMatchesPack(session, pack)) {
            this.logger.warn(`Stripe session ${session.id}: paid ${session.amount_total} ${session.currency} does not match pack ${pack.id}`);
            throw new common_1.BadRequestException('This payment does not match the pack price. Please contact support.');
        }
        const totalCredits = pack.ordersCount + (pack.bonusCredits || 0);
        const packName = pack.name || 'Order Credit Pack';
        if (totalCredits <= 0) {
            throw new common_1.BadRequestException('This pack has no credits.');
        }
        const idempotencyKey = `STRIPE_SESSION:${session.id}`;
        return this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${session.id}))`;
            const existing = await tx.creditLedger.findFirst({
                where: {
                    OR: [{ idempotencyKey }, { restaurantId: restaurant.id, refId: session.id }],
                },
            });
            if (existing) {
                return {
                    success: true,
                    message: 'Credits for this payment have already been applied to your balance.',
                    packName,
                    creditsAdded: existing.delta,
                    newBalance: existing.balanceAfter,
                    paymentMethod: 'STRIPE',
                    invoiceRef: existing.refId,
                    isDuplicate: true,
                };
            }
            const updatedRest = await tx.restaurant.update({
                where: { id: restaurant.id },
                data: {
                    creditBalance: {
                        increment: totalCredits,
                    },
                },
                select: { creditBalance: true, name: true },
            });
            const ledgerEntry = await tx.creditLedger.create({
                data: {
                    restaurantId: restaurant.id,
                    delta: totalCredits,
                    reason: 'PACK_PURCHASE',
                    refId: session.id,
                    idempotencyKey,
                    balanceAfter: updatedRest.creditBalance,
                },
            });
            return {
                success: true,
                message: `Successfully topped up ${totalCredits.toLocaleString()} credits via Stripe!`,
                packName,
                creditsAdded: totalCredits,
                newBalance: updatedRest.creditBalance,
                paymentMethod: 'STRIPE',
                invoiceRef: ledgerEntry.refId,
                createdAt: ledgerEntry.createdAt,
            };
        });
    }
    async purchasePack(dto, userId, returnUrl) {
        return this.createStripeCheckoutSession({ restaurantId: dto.restaurantId, packId: dto.packId, currency: dto.currency }, userId, returnUrl);
    }
    async adjustCredits(dto, adminUserId) {
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: dto.restaurantId },
        });
        if (!restaurant) {
            throw new common_1.NotFoundException(`Restaurant ${dto.restaurantId} not found.`);
        }
        if (dto.delta === 0) {
            throw new common_1.BadRequestException(`Adjustment delta cannot be 0.`);
        }
        const refId = `ADMIN_ADJ_${Date.now()}_${adminUserId.substring(0, 8)}`;
        return this.prisma.$transaction(async (tx) => {
            const updatedRest = await tx.restaurant.update({
                where: { id: restaurant.id },
                data: {
                    creditBalance: {
                        increment: dto.delta,
                    },
                },
                select: { creditBalance: true, name: true },
            });
            const ledgerEntry = await tx.creditLedger.create({
                data: {
                    restaurantId: restaurant.id,
                    delta: dto.delta,
                    reason: dto.reason.trim().toUpperCase() || 'ADMIN_ADJUSTMENT',
                    refId,
                    balanceAfter: updatedRest.creditBalance,
                },
            });
            return {
                success: true,
                message: `Credit adjusted by ${dto.delta > 0 ? '+' : ''}${dto.delta}`,
                newBalance: updatedRest.creditBalance,
                entry: ledgerEntry,
            };
        });
    }
};
exports.CreditsService = CreditsService;
exports.CreditsService = CreditsService = CreditsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        restaurant_access_service_1.RestaurantAccessService])
], CreditsService);
//# sourceMappingURL=credits.service.js.map